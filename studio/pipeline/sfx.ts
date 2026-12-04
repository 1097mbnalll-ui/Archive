import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { run } from "./ffmpeg";
import { projectDir } from "./paths";

// Sound design. Specific effects (paper, footsteps, camels) come from the
// ElevenLabs sound-effects model; the wind bed can also be synthesised so a
// project always has an atmosphere, even before any key is configured.

const key = () => process.env.ELEVENLABS_API_KEY ?? "proxy-injected";

export const generateSfx = async (slug: string, name: string, prompt: string, seconds: number, influence = 0.45) => {
  const res = await fetch("https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_192", {
    method: "POST",
    headers: { "xi-api-key": key(), "Content-Type": "application/json" },
    body: JSON.stringify({ text: prompt, duration_seconds: seconds, prompt_influence: influence }),
  });
  if (!res.ok) throw new Error(`ElevenLabs SFX ${name}: ${res.status} ${await res.text()}`);
  const dir = join(projectDir(slug), "audio", "sfx");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${name}.mp3`), Buffer.from(await res.arrayBuffer()));
  return `${slug}/audio/sfx/${name}.mp3`;
};

/**
 * Desert wind, synthesised: two decorrelated brown-noise channels, band-limited,
 * with slow independent gusts and a faint high "hiss" of moving sand.
 */
export const synthWindBed = async (slug: string, seconds = 90) => {
  const dir = join(projectDir(slug), "audio", "ambience");
  await mkdir(dir, { recursive: true });
  const out = join(dir, "bed.wav");
  const graph = [
    `anoisesrc=color=brown:amplitude=0.9:seed=11:d=${seconds}[b1]`,
    `anoisesrc=color=brown:amplitude=0.9:seed=29:d=${seconds}[b2]`,
    `anoisesrc=color=pink:amplitude=0.25:seed=47:d=${seconds}[p]`,
    `[b1]highpass=f=45,lowpass=f=520,volume='0.55+0.3*sin(2*PI*0.071*t)+0.15*sin(2*PI*0.23*t+1.3)':eval=frame[l]`,
    `[b2]highpass=f=45,lowpass=f=480,volume='0.55+0.3*sin(2*PI*0.063*t+0.7)+0.15*sin(2*PI*0.19*t+2.1)':eval=frame[r]`,
    `[p]highpass=f=2500,lowpass=f=7000,volume='0.35*pow(max(0,sin(2*PI*0.071*t)),2)':eval=frame,asplit[pl][pr]`,
    `[l][pl]amix=inputs=2:normalize=0[lm]`,
    `[r][pr]amix=inputs=2:normalize=0[rm]`,
    `[lm][rm]join=inputs=2:channel_layout=stereo,afade=t=in:d=2,volume=0.8,alimiter=limit=0.7[out]`,
  ].join(";");
  await run("ffmpeg", ["-v", "error", "-y", "-filter_complex", graph, "-map", "[out]", "-ar", "48000", out]);
  return `${slug}/audio/ambience/bed.wav`;
};

// ── Sound design sheet ────────────────────────────────────────────────────
// projects/<slug>/sound-design.json lists every effect with its description,
// placement, length, level and the reason it is there. This places them into
// the scenes, and (only when asked, with --yes) generates the missing ones.

export type DesignCue = {
  id: string;
  scene: string;
  /** Start: seconds from scene start, or the start/end of a narration word, plus offset. */
  at?: number;
  atWord?: number;
  atWordEnd?: number;
  offset?: number;
  /** Length: seconds, or up to the start/end of a word (plus untilOffset). */
  duration: number;
  untilWord?: number;
  untilWordEnd?: number;
  untilOffset?: number;
  gainDb: number;
  fadeIn?: number;
  fadeOut?: number;
  duck?: boolean;
  loop?: boolean;
  prompt: string;
  source: "elevenlabs" | "freesound" | "file";
  file?: string;
  license?: string;
  reason: string;
};

export const soundDesign = async (slug: string, opts: { generate: boolean; yes: boolean; log: (s: string) => void }) => {
  const { readFile } = await import("node:fs/promises");
  const { existsSync } = await import("node:fs");
  const { PROJECTS } = await import("./paths");
  const { loadScenes, saveScenes, resolve } = await import("./project");
  const sheet = JSON.parse(await readFile(join(projectDir(slug), "sound-design.json"), "utf8")) as { cues: DesignCue[] };
  const fileOf = (c: DesignCue) => c.file ?? `${slug}/audio/sfx/${c.id}.mp3`;
  const missing = sheet.cues.filter((c) => !existsSync(join(PROJECTS, fileOf(c))));
  for (const c of sheet.cues) opts.log(`${existsSync(join(PROJECTS, fileOf(c))) ? "ready  " : "missing"}  ${c.id.padEnd(16)} ${c.scene.padEnd(10)} ${c.duration.toFixed(1)}s  ${c.gainDb} dB  ${c.source}`);
  if (opts.generate) {
    const gen = missing.filter((c) => c.source === "elevenlabs");
    const seconds = gen.reduce((a, c) => a + Math.min(22, Math.max(0.5, c.duration)), 0);
    opts.log(`\n${gen.length} effects to generate with ElevenLabs, ${seconds.toFixed(1)} s in all.`);
    if (!opts.yes) opts.log("Check the current ElevenLabs sound-effects price for that length, then run again with --yes.");
    else
      for (const c of gen) {
        opts.log(`generating ${c.id}…`);
        await generateSfx(slug, c.id, c.prompt, Math.min(22, Math.max(0.5, c.duration)), 0.55);
      }
  }
  // Anchors are turned into seconds from the narration as it stands now; run
  // this again whenever the voice is regenerated.
  const rp = await resolve(slug);
  const fps = rp.meta.fps;
  const ids = new Set(sheet.cues.map((c) => c.id));
  const scenes = await loadScenes(slug);
  for (const s of scenes.scenes) {
    s.sfx = s.sfx.filter((x) => !x.id || !ids.has(x.id));
    const r = rp.scenes.find((x) => x.id === s.id);
    const word = (i: number, end: boolean) => {
      const w = r?.take?.words[Math.min(i, (r.take?.words.length ?? 1) - 1)];
      return (r ? r.voFrame / fps : 0) + (w ? (end ? w.end : w.start) : 0);
    };
    for (const c of sheet.cues.filter((c) => c.scene === s.id && existsSync(join(PROJECTS, fileOf(c))))) {
      const start = (c.atWord !== undefined ? word(c.atWord, false) : c.atWordEnd !== undefined ? word(c.atWordEnd, true) : (c.at ?? 0)) + (c.offset ?? 0);
      const until = c.untilWord !== undefined ? word(c.untilWord, false) : c.untilWordEnd !== undefined ? word(c.untilWordEnd, true) : null;
      const duration = until !== null ? Math.max(0.2, until + (c.untilOffset ?? 0) - start) : c.duration;
      s.sfx.push({
        id: c.id,
        file: fileOf(c),
        at: Number(start.toFixed(3)),
        duration: Number(duration.toFixed(3)),
        volume: Number(Math.pow(10, c.gainDb / 20).toFixed(4)),
        fadeIn: c.fadeIn,
        fadeOut: c.fadeOut,
        duck: c.duck,
        loop: c.loop,
      });
    }
  }
  await saveScenes(slug, scenes);
  await resolve(slug);
  opts.log(`\nplaced ${sheet.cues.length - missing.length} of ${sheet.cues.length} effects into scenes.json`);
};
