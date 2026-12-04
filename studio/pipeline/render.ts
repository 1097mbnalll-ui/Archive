import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { audioPlan } from "../shared/audioPlan";
import type { ResolvedProject } from "../shared/types";
import { run } from "./ffmpeg";
import { CACHE, PROJECTS, RENDERS, STUDIO } from "./paths";
import { ambienceFile, resolve } from "./project";

// Export in chunks cut at scene boundaries. Each chunk is fingerprinted by the
// data of every scene visible in it (plus the renderer's own code), so editing
// one scene re-renders only the chunks that show it. Picture and sound are
// produced separately and joined at the end; the soundtrack is mixed from the
// same audio plan the preview uses.

export type Quality = "1080p" | "2160p";
export type Progress = (p: { stage: string; progress: number; detail?: string }) => void;

const sha = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 16);

const filesUnder = async (dir: string): Promise<string[]> => {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await filesUnder(p)));
    else out.push(p);
  }
  return out;
};

/** Hash of the composition source: a code change invalidates every chunk. */
const codeHash = async () => {
  const files = [...(await filesUnder(join(STUDIO, "remotion"))), ...(await filesUnder(join(STUDIO, "shared")))].sort();
  const parts = await Promise.all(files.map(async (f) => `${f}:${(await readFile(f)).toString("base64").length}:${sha((await readFile(f)).toString())}`));
  return sha(parts.join("|"));
};

/** Fingerprint of a referenced file (path + size + mtime). */
const fileStamp = async (rel: string) => {
  const p = join(PROJECTS, rel);
  if (!existsSync(p)) return `${rel}:missing`;
  const s = await stat(p);
  return `${rel}:${s.size}:${s.mtimeMs}`;
};

const referencedFiles = (o: unknown, acc: Set<string>) => {
  if (typeof o === "string" && /\.(jpe?g|png|webp|mp3|wav|m4a)$/i.test(o)) acc.add(o);
  else if (Array.isArray(o)) o.forEach((x) => referencedFiles(x, acc));
  else if (o && typeof o === "object") Object.values(o).forEach((x) => referencedFiles(x, acc));
  return acc;
};

let bundled: { hash: string; url: string } | null = null;

const getBundle = async (hash: string, log: Progress) => {
  if (bundled?.hash === hash) return bundled.url;
  log({ stage: "bundle", progress: 0 });
  const url = await bundle({
    entryPoint: join(STUDIO, "remotion", "index.ts"),
    publicDir: PROJECTS,
    outDir: join(CACHE, "bundle"),
    onProgress: (p) => log({ stage: "bundle", progress: p / 100 }),
  });
  bundled = { hash, url };
  return url;
};

export type RenderResult = { file: string; chunks: { index: number; reused: boolean; frames: [number, number] }[] };

export const renderFilm = async (
  slug: string,
  opts: { quality?: Quality; scenes?: string[]; log?: Progress; concurrency?: number } = {},
): Promise<RenderResult> => {
  const log = opts.log ?? ((p) => console.log(`[${p.stage}] ${(p.progress * 100).toFixed(0)}% ${p.detail ?? ""}`));
  const quality = opts.quality ?? "1080p";
  const scale = quality === "2160p" ? 2 : 1;
  const rp: ResolvedProject = await resolve(slug);
  const ambience = ambienceFile(slug);
  const code = await codeHash();
  const serveUrl = await getBundle(code, log);
  const inputProps = { slug, resolved: rp, ambience };
  const composition = await selectComposition({ serveUrl, id: "Documentary", inputProps, chromiumOptions: { gl: "swangle" } });

  const chunkDir = join(CACHE, "chunks", slug, quality);
  const outDir = join(RENDERS, slug);
  await mkdir(chunkDir, { recursive: true });
  await mkdir(outDir, { recursive: true });

  // chunk boundaries = scene starts
  const starts = rp.scenes.map((s) => s.startFrame);
  const ranges: [number, number][] = starts.map((s, i) => [s, (i + 1 < starts.length ? starts[i + 1] : rp.durationInFrames) - 1]);
  const result: RenderResult = { file: "", chunks: [] };
  const list: string[] = [];

  for (let i = 0; i < ranges.length; i++) {
    const [a, b] = ranges[i];
    if (b < a) continue;
    const visible = rp.scenes.filter((s) => s.startFrame <= b && s.startFrame + s.durationInFrames - 1 >= a);
    const files = [...referencedFiles(visible, new Set<string>())].sort();
    const stamps = await Promise.all(files.map(fileStamp));
    const key = sha(JSON.stringify({ code, a, b, scale, meta: { ...rp.meta, updatedAt: 0, createdAt: 0 }, visible: visible.map((s) => ({ ...s, take: s.take && { ...s.take, file: s.take.file } })), stamps }));
    const file = join(chunkDir, `${String(i).padStart(3, "0")}-${key}.mp4`);
    const reused = existsSync(file);
    const forced = opts.scenes?.includes(rp.scenes[i].id);
    if (!reused || forced) {
      log({ stage: "picture", progress: i / ranges.length, detail: `${rp.scenes[i].title} (${b - a + 1} frames)` });
      await renderMedia({
        serveUrl,
        composition,
        inputProps,
        codec: "h264",
        outputLocation: file,
        frameRange: [a, b],
        muted: true,
        crf: 16,
        scale,
        imageFormat: "jpeg",
        jpegQuality: 94,
        concurrency: opts.concurrency ?? 3,
        chromiumOptions: { gl: "swangle" },
        onProgress: ({ progress }) => log({ stage: "picture", progress: (i + progress) / ranges.length, detail: rp.scenes[i].title }),
      });
    }
    result.chunks.push({ index: i, reused: reused && !forced, frames: [a, b] });
    list.push(`file '${file}'`);
  }

  // stale chunks of this quality are removed
  const keep = new Set(list.map((l) => l.slice(6, -1)));
  for (const f of await readdir(chunkDir)) if (!keep.has(join(chunkDir, f))) await rm(join(chunkDir, f));

  log({ stage: "assemble", progress: 0 });
  const listFile = join(chunkDir, "concat.txt");
  await writeFile(listFile, list.join("\n"));
  const picture = join(chunkDir, "picture.mp4");
  await run("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", picture]);

  log({ stage: "sound", progress: 0 });
  const sound = await mixSoundtrack(rp, ambience, join(chunkDir, "sound.m4a"));
  const file = join(outDir, `${slug}-${quality}.mp4`);
  const args = ["-v", "error", "-y", "-i", picture];
  if (sound) args.push("-i", sound, "-map", "0:v", "-map", "1:a", "-c:a", "copy");
  args.push("-c:v", "copy", "-movflags", "+faststart", "-shortest", file);
  await run("ffmpeg", args);
  result.file = file;
  await writeFile(join(outDir, `render-log-${quality}.json`), JSON.stringify({ at: new Date().toISOString(), ...result }, null, 2));
  log({ stage: "done", progress: 1, detail: file });
  return result;
};

/**
 * Mix narration, effects, ambience and optional music. The bed ducks under
 * the narrator (sidechain), and the master is normalised for broadcast-like
 * loudness (-16 LUFS integrated, -1.5 dBTP).
 */
export const mixSoundtrack = async (rp: ResolvedProject, ambience: string | null, out: string): Promise<string | null> => {
  const { fps } = rp.meta;
  const total = rp.durationInFrames / fps;
  const cues = audioPlan(rp, ambience).filter((c) => existsSync(join(PROJECTS, c.src)));
  if (!cues.length) return null;
  const args = ["-v", "error", "-y"];
  const chains: string[] = [];
  const voice: string[] = [];
  const bed: string[] = [];
  const hits: string[] = [];
  cues.forEach((c, i) => {
    if (c.loop) args.push("-stream_loop", "-1");
    args.push("-i", join(PROJECTS, c.src));
    const start = c.fromFrame / fps;
    const len = c.durationInFrames ? c.durationInFrames / fps : null;
    const f = [`aformat=sample_rates=48000:channel_layouts=stereo`];
    if (len) f.push(`atrim=0:${len.toFixed(3)}`);
    if (c.fadeInSec) f.push(`afade=t=in:d=${c.fadeInSec}`);
    if (c.fadeOutSec && len) f.push(`afade=t=out:st=${Math.max(0, len - c.fadeOutSec).toFixed(3)}:d=${c.fadeOutSec}`);
    f.push(`volume=${c.volume}`, `adelay=${Math.round(start * 1000)}:all=1`);
    chains.push(`[${i}:a]${f.join(",")}[c${i}]`);
    (c.role === "voice" ? voice : c.role === "hit" ? hits : bed).push(`[c${i}]`);
  });
  const g = [...chains];
  if (voice.length) g.push(`${voice.join("")}amix=inputs=${voice.length}:normalize=0:duration=longest,apad=whole_dur=${total.toFixed(3)}[vo]`);
  if (bed.length) g.push(`${bed.join("")}amix=inputs=${bed.length}:normalize=0:duration=longest,apad=whole_dur=${total.toFixed(3)}[bed]`);
  if (voice.length && bed.length) {
    g.push(`[vo]asplit=2[vo1][vo2]`);
    g.push(`[bed][vo2]sidechaincompress=threshold=0.04:ratio=5:attack=60:release=700:makeup=1[ducked]`);
    g.push(`[vo1][ducked]amix=inputs=2:normalize=0[mix]`);
  } else if (voice.length || bed.length) g.push(`${voice.length ? "[vo]" : "[bed]"}anull[mix]`);
  if (hits.length) {
    // hits (a twig snapping, a drop) sit on top of the mix, never pushed under the voice
    g.push(`${hits.join("")}amix=inputs=${hits.length}:normalize=0:duration=longest,apad=whole_dur=${total.toFixed(3)}[hits]`);
    if (voice.length || bed.length) {
      g.push(`[mix][hits]amix=inputs=2:normalize=0[mixh]`);
      g.push(`[mixh]anull[mix2]`);
    } else g.push(`[hits]anull[mix2]`);
  } else g.push(`[mix]anull[mix2]`);
  // Loudness is set by the narrator. Without narration the bed keeps its own
  // (quiet) level: normalising wind alone to speech loudness would be absurd.
  // Two passes, linear: the whole mix moves by one gain, so designed silences
  // stay silent (single-pass loudnorm would pump them up).
  const target = "I=-16:TP=-1.5:LRA=11";
  let master = "alimiter=limit=0.84";
  if (voice.length) {
    const probe = [...g, `[mix2]atrim=0:${total.toFixed(3)},loudnorm=${target}:print_format=json[out]`];
    const err = await run("ffmpeg", ["-v", "info", "-nostats", ...args.slice(2), "-filter_complex", probe.join(";"), "-map", "[out]", "-f", "null", "-"], true);
    const m = JSON.parse(err.slice(err.lastIndexOf("{"), err.lastIndexOf("}") + 1)) as Record<string, string>;
    master = `loudnorm=${target}:linear=true:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}`;
  }
  g.push(`[mix2]atrim=0:${total.toFixed(3)},${master}[out]`);
  args.push("-filter_complex", g.join(";"), "-map", "[out]", "-ar", "48000", "-c:a", "aac", "-b:a", "256k", out);
  await run("ffmpeg", args);
  return out;
};

/** A single frame as PNG, for review and for the studio's scene thumbnails. */
export const renderFrame = async (slug: string, frame: number, output: string, scale = 0.5) => {
  const rp = await resolve(slug);
  const serveUrl = await getBundle(await codeHash(), () => {});
  const inputProps = { slug, resolved: rp, ambience: ambienceFile(slug) };
  const composition = await selectComposition({ serveUrl, id: "Documentary", inputProps, chromiumOptions: { gl: "swangle" } });
  await renderStill({ serveUrl, composition, inputProps, frame, output, scale, chromiumOptions: { gl: "swangle" } });
  return output;
};
