import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import sharp from "sharp";
import { depthForProject } from "../pipeline/depth";
import { generateImage, importCommons, loadManifest, saveManifest, searchCommons, storeImage, type Candidate } from "../pipeline/images";
import { CACHE, PROJECTS, RENDERS, SHARED, STUDIO, projectDir } from "../pipeline/paths";
import {
  ambienceFile,
  createProject,
  listProjects,
  loadMeta,
  loadResearch,
  loadScenes,
  loadScript,
  loadTakes,
  resolve,
  saveMeta,
  saveResearch,
  saveScenes,
  saveScript,
} from "../pipeline/project";
import { renderFilm, type Quality } from "../pipeline/render";
import { generateSfx, synthWindBed } from "../pipeline/sfx";
import { alignRecording, listVoices, takeHash, voiceParagraph } from "../pipeline/voice";
import type { ProjectMeta, Scenes, Script } from "../shared/types";
import { getJob, listJobs, startJob } from "./jobs";

// The studio's backend: project files over HTTP, and every production step
// (narration, images, depth, sound, export) exposed as a job. Nothing here is
// a mock: each endpoint calls the same pipeline the CLI uses.

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 200 * 1024 * 1024 } });
app.use(express.json({ limit: "20mb" }));

const SLUG = /^[\p{L}\p{N}][\p{L}\p{N}-]{0,80}$/u;
const ID = /^[a-z0-9][a-z0-9-]{0,60}$/;

const slugOf = (req: Request) => {
  const slug = String(req.params.slug);
  if (!SLUG.test(slug) || slug.startsWith("_")) throw Object.assign(new Error("Invalid project"), { status: 400 });
  if (!existsSync(projectDir(slug))) throw Object.assign(new Error("No such project"), { status: 404 });
  return slug;
};

const asyncRoute =
  (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

const needMeta = async (slug: string): Promise<ProjectMeta> => {
  const m = await loadMeta(slug);
  if (!m) throw Object.assign(new Error("No project.json"), { status: 404 });
  return m;
};

// ── services: are the keys reachable? (checked against harmless endpoints) ──
let serviceCache: { at: number; value: Record<string, { ok: boolean; message: string }> } | null = null;
const probe = async (url: string, headers: Record<string, string>) => {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    if (res.ok) return { ok: true, message: "متصل" };
    if (res.status === 401 || res.status === 403) return { ok: false, message: "المفتاح غير مضبوط أو غير صالح" };
    return { ok: false, message: `الخدمة ردّت بالرمز ${res.status}` };
  } catch (e) {
    // undici nests the proxy's answer a few causes deep
    let cause = "";
    for (let c: unknown = e; c && typeof c === "object"; c = (c as { cause?: unknown }).cause) cause += ` ${(c as Error).message}`;
    if (/403|tunnel/i.test(cause))
      return { ok: false, message: "المضيف غير مسموح في إعدادات شبكة البيئة؛ يُفتح عند حفظ المفتاح سرًّا شبكيًا (Network secret) لهذا المضيف" };
    return { ok: false, message: `تعذّر الوصول: ${cause}` };
  }
};
app.get(
  "/api/status",
  asyncRoute(async (req, res) => {
    if (!serviceCache || Date.now() - serviceCache.at > 60_000 || req.query.refresh) {
      const [elevenlabs, openai] = await Promise.all([
        probe("https://api.elevenlabs.io/v1/user", { "xi-api-key": process.env.ELEVENLABS_API_KEY ?? "proxy-injected" }),
        probe("https://api.openai.com/v1/models", { Authorization: `Bearer ${process.env.OPENAI_API_KEY ?? "proxy-injected"}` }),
      ]);
      serviceCache = { at: Date.now(), value: { elevenlabs, openai } };
    }
    res.json(serviceCache.value);
  }),
);

// ── projects ──
app.get("/api/projects", asyncRoute(async (_req, res) => res.json(await listProjects())));

app.post(
  "/api/projects",
  asyncRoute(async (req, res) => {
    const { title, targetSeconds, width, height } = req.body ?? {};
    if (typeof title !== "string" || !title.trim()) throw Object.assign(new Error("Title required"), { status: 400 });
    const meta = await createProject(title.trim(), {
      targetSeconds: Number(targetSeconds) || 120,
      width: Number(width) || 1920,
      height: Number(height) || 1080,
    });
    await saveScript(meta.slug, { paragraphs: [] });
    await saveScenes(meta.slug, { scenes: [] });
    res.status(201).json(meta);
  }),
);

app.get(
  "/api/projects/:slug",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const meta = await needMeta(slug);
    const [script, scenes, research, images, takes] = await Promise.all([
      loadScript(slug),
      loadScenes(slug),
      loadResearch(slug),
      loadManifest(slug),
      loadTakes(slug),
    ]);
    const voice = Object.fromEntries(
      script.paragraphs.map((p) => {
        const t = takes[p.id];
        return [p.id, t ? { file: t.file, duration: t.duration, fresh: t.hash === takeHash(p.text, meta) } : null];
      }),
    );
    const sfxDir = join(projectDir(slug), "audio", "sfx");
    const sfx = existsSync(sfxDir) ? (await readdir(sfxDir)).filter((f) => /\.(mp3|wav)$/.test(f)).map((f) => `${slug}/audio/sfx/${f}`) : [];
    res.json({ meta, script, scenes, research, images, voice, sfx, ambience: ambienceFile(slug) });
  }),
);

/** The timeline exactly as the renderer will see it, with assets served under /files. */
app.get(
  "/api/projects/:slug/resolved",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    res.json({ resolved: await resolve(slug, "/files"), ambience: ambienceFile(slug) });
  }),
);

const afterSave = async (slug: string) => {
  await resolve(slug); // keep resolved.json (used by the CLI and Remotion Studio) in step
};

app.put(
  "/api/projects/:slug/meta",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const cur = await needMeta(slug);
    const next = { ...cur, ...req.body, slug: cur.slug, createdAt: cur.createdAt } as ProjectMeta;
    await saveMeta(slug, next);
    await afterSave(slug);
    res.json(await loadMeta(slug));
  }),
);
app.put(
  "/api/projects/:slug/script",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const s = req.body as Script;
    if (!Array.isArray(s?.paragraphs)) throw Object.assign(new Error("paragraphs[] required"), { status: 400 });
    await saveScript(slug, s);
    await afterSave(slug);
    res.json(s);
  }),
);
app.put(
  "/api/projects/:slug/scenes",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const s = req.body as Scenes;
    if (!Array.isArray(s?.scenes)) throw Object.assign(new Error("scenes[] required"), { status: 400 });
    await saveScenes(slug, s);
    await afterSave(slug);
    res.json(s);
  }),
);
app.put(
  "/api/projects/:slug/research",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    await saveResearch(slug, req.body);
    res.json(req.body);
  }),
);

// ── narration ──
app.get("/api/voices", asyncRoute(async (_req, res) => res.json(await listVoices())));

app.post(
  "/api/projects/:slug/voice",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const only: string[] | undefined = Array.isArray(req.body?.paragraphs) ? req.body.paragraphs : undefined;
    const job = startJob("voice", slug, only?.length === 1 ? `تعليق الفقرة ${only[0]}` : "تعليق صوتي", async (report) => {
      const meta = await needMeta(slug);
      const { paragraphs } = await loadScript(slug);
      const todo = paragraphs.filter((p) => !only || only.includes(p.id));
      for (let i = 0; i < todo.length; i++) {
        const p = todo[i];
        const at = paragraphs.indexOf(p);
        report({ stage: "voice", progress: i / todo.length, detail: p.id });
        await voiceParagraph(slug, meta, p, paragraphs[at - 1], paragraphs[at + 1]);
      }
      await afterSave(slug);
      return { voiced: todo.map((p) => p.id) };
    });
    res.status(202).json(job);
  }),
);

app.post(
  "/api/projects/:slug/voice/:pid/recording",
  upload.single("audio"),
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const file = req.file;
    if (!file) throw Object.assign(new Error("audio file required"), { status: 400 });
    const pid = String(req.params.pid);
    const job = startJob("align", slug, `محاذاة تسجيل ${pid}`, async () => {
      const meta = await needMeta(slug);
      const { paragraphs } = await loadScript(slug);
      const p = paragraphs.find((x) => x.id === pid);
      if (!p) throw new Error(`No paragraph ${pid}`);
      const take = await alignRecording(slug, meta, p, file.buffer, file.originalname || `${pid}${extname(file.originalname) || ".mp3"}`);
      await afterSave(slug);
      return take;
    });
    res.status(202).json(job);
  }),
);

// ── images ──
app.get(
  "/api/commons/search",
  asyncRoute(async (req, res) => {
    const q = String(req.query.q ?? "").trim();
    if (!q) return res.json([]);
    res.json(await searchCommons(q, 18, Number(req.query.minWidth) || 1600));
  }),
);

const imageId = (raw: unknown) => {
  const id = String(raw ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!ID.test(id)) throw Object.assign(new Error("Image id: latin letters, digits and dashes"), { status: 400 });
  return id;
};

const withDepth = async (slug: string, id: string, report: (p: { stage: string }) => void) => {
  report({ stage: "depth" });
  await depthForProject(slug, [id]);
  return (await loadManifest(slug)).find((a) => a.id === id);
};

app.post(
  "/api/projects/:slug/images/commons",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const id = imageId(req.body?.id);
    const c = req.body?.candidate as Candidate;
    if (!c?.descriptionUrl) throw Object.assign(new Error("candidate required"), { status: 400 });
    const job = startJob("image", slug, `استيراد ${id}`, async (report) => {
      report({ stage: "download" });
      await importCommons(slug, id, c);
      return withDepth(slug, id, report);
    });
    res.status(202).json(job);
  }),
);

app.post(
  "/api/projects/:slug/images/upload",
  upload.single("image"),
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const id = imageId(req.body?.id);
    const file = req.file;
    if (!file) throw Object.assign(new Error("image file required"), { status: 400 });
    const author = String(req.body?.author ?? "").trim();
    const license = String(req.body?.license ?? "").trim();
    const kind = req.body?.kind === "illustration" ? "illustration" : "photo";
    const job = startJob("image", slug, `رفع ${id}`, async (report) => {
      report({ stage: "store" });
      await storeImage(slug, id, file.buffer, {
        origin: "upload",
        title: String(req.body?.title ?? file.originalname),
        author: author || undefined,
        license: license || undefined,
        // what the viewer reads on screen: never present an illustration as a record
        credit: kind === "illustration" ? "صورة توضيحية" : [author, license].filter(Boolean).join(" · ") || "صورة مرفوعة",
        notes: kind === "illustration" ? "Illustration supplied by the producer — not a historical record." : undefined,
      });
      return withDepth(slug, id, report);
    });
    res.status(202).json(job);
  }),
);

app.post(
  "/api/projects/:slug/images/generate",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const id = imageId(req.body?.id);
    const prompt = String(req.body?.prompt ?? "").trim();
    if (prompt.length < 10) throw Object.assign(new Error("Describe the image"), { status: 400 });
    // policy carried into every prompt: no faces, never a prophet
    const guarded =
      `${prompt}\n\nDocumentary still, natural light, photographic realism. ` +
      "No visible faces: people only as distant figures seen from behind, silhouettes or hands. " +
      "Never depict any prophet. No text, no logos, no modern objects.";
    const job = startJob("image", slug, `توليد ${id}`, async (report) => {
      report({ stage: "generate" });
      await generateImage(slug, id, guarded);
      return withDepth(slug, id, report);
    });
    res.status(202).json(job);
  }),
);

app.post(
  "/api/projects/:slug/images/:id/depth",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const id = imageId(req.params.id);
    const job = startJob("depth", slug, `عمق ${id}`, (report) => withDepth(slug, id, report));
    res.status(202).json(job);
  }),
);

/** Small previews for the library and pickers (cached; regenerated when the master changes). */
app.get(
  "/api/projects/:slug/thumb/:id",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const id = imageId(req.params.id);
    const kind = req.query.depth ? "depth" : "image";
    const a = (await loadManifest(slug)).find((x) => x.id === id);
    const rel = kind === "depth" ? a?.depth : a?.file;
    if (!rel) throw Object.assign(new Error("No such image"), { status: 404 });
    const src = join(PROJECTS, rel);
    const s = await stat(src);
    const out = join(CACHE, "thumbs", slug, `${id}-${kind}-${Math.round(s.mtimeMs)}.jpg`);
    if (!existsSync(out)) {
      await mkdir(join(CACHE, "thumbs", slug), { recursive: true });
      await sharp(src).resize(640, 400, { fit: "inside" }).jpeg({ quality: 80 }).toFile(out);
    }
    res.sendFile(out, { dotfiles: "allow" });
  }),
);

app.put(
  "/api/projects/:slug/images/:id",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const id = imageId(req.params.id);
    const all = await loadManifest(slug);
    const a = all.find((x) => x.id === id);
    if (!a) throw Object.assign(new Error("No such image"), { status: 404 });
    if (typeof req.body?.credit === "string") a.credit = req.body.credit;
    if (typeof req.body?.notes === "string") a.notes = req.body.notes;
    await saveManifest(slug, all);
    res.json(a);
  }),
);

// ── sound ──
app.post(
  "/api/projects/:slug/ambience/wind",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const job = startJob("sound", slug, "رياح الخلفية", async () => {
      const rp = await resolve(slug);
      await synthWindBed(slug, Math.ceil(rp.durationInFrames / rp.meta.fps) + 10);
      await afterSave(slug);
      return { file: ambienceFile(slug) };
    });
    res.status(202).json(job);
  }),
);

app.post(
  "/api/projects/:slug/sfx",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const name = imageId(req.body?.name);
    const prompt = String(req.body?.prompt ?? "").trim();
    const seconds = Math.min(22, Math.max(0.5, Number(req.body?.seconds) || 4));
    if (!prompt) throw Object.assign(new Error("prompt required"), { status: 400 });
    const job = startJob("sound", slug, `مؤثر ${name}`, async () => ({ file: await generateSfx(slug, name, prompt, seconds) }));
    res.status(202).json(job);
  }),
);

app.post(
  "/api/projects/:slug/music",
  upload.single("music"),
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const file = req.file;
    if (!file) throw Object.assign(new Error("music file required"), { status: 400 });
    const ext = (extname(file.originalname) || ".mp3").toLowerCase();
    if (![".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"].includes(ext)) throw Object.assign(new Error("Unsupported audio type"), { status: 400 });
    const dir = join(projectDir(slug), "audio", "music");
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, `music${ext}`), file.buffer);
    const meta = await needMeta(slug);
    await saveMeta(slug, { ...meta, music: { ...meta.music, file: `${slug}/audio/music/music${ext}` } });
    await afterSave(slug);
    res.json(await loadMeta(slug));
  }),
);

// ── export ──
app.post(
  "/api/projects/:slug/render",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const quality: Quality = req.body?.quality === "2160p" ? "2160p" : "1080p";
    const scenes: string[] | undefined = Array.isArray(req.body?.scenes) ? req.body.scenes : undefined;
    const label = scenes?.length ? `إعادة إنتاج مشهد (${scenes.join("، ")})` : quality === "2160p" ? "تصدير 4K" : "تصدير 1080p";
    const job = startJob(
      "render",
      slug,
      label,
      async (report) => {
        const r = await renderFilm(slug, {
          quality,
          scenes,
          log: (p) => report({ stage: p.stage, progress: p.stage === "picture" ? p.progress * 0.92 : p.stage === "done" ? 1 : 0.95, detail: p.detail }),
        });
        const s = await stat(r.file);
        return { ...r, url: `/renders/${slug}/${slug}-${quality}.mp4?v=${Math.round(s.mtimeMs)}`, bytes: s.size };
      },
      { exclusive: true },
    );
    res.status(202).json(job);
  }),
);

app.get(
  "/api/projects/:slug/renders",
  asyncRoute(async (req, res) => {
    const slug = slugOf(req);
    const out = [];
    for (const q of ["1080p", "2160p"]) {
      const f = join(RENDERS, slug, `${slug}-${q}.mp4`);
      if (!existsSync(f)) continue;
      const s = await stat(f);
      const logFile = join(RENDERS, slug, `render-log-${q}.json`);
      const log = existsSync(logFile) ? JSON.parse(await readFile(logFile, "utf8")) : null;
      out.push({ quality: q, url: `/renders/${slug}/${slug}-${q}.mp4?v=${Math.round(s.mtimeMs)}`, bytes: s.size, at: s.mtime.toISOString(), log });
    }
    res.json(out);
  }),
);

app.get("/api/jobs", (req, res) => {
  res.json(listJobs(req.query.slug ? String(req.query.slug) : undefined));
});
app.get("/api/jobs/:id", (req, res) => {
  const j = getJob(String(req.params.id));
  if (!j) return res.status(404).json({ error: "No such job" });
  res.json(j);
});

// ── files ──
app.use("/files", express.static(PROJECTS, { fallthrough: false, index: false }));
app.use("/renders", express.static(RENDERS, { fallthrough: false, index: false }));
const web = join(STUDIO, "web", "dist");
if (existsSync(web)) {
  app.use(express.static(web));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(join(web, "index.html")));
}

app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(err.status ?? 500).json({ error: err.message });
});

const port = Number(process.env.PORT) || 4310;
const host = process.env.HOST || "127.0.0.1";
if (!existsSync(SHARED)) console.warn(`Shared assets missing at ${SHARED}: run "npm run pipe -- textures" first.`);
app.listen(port, host, () => console.log(`Documentary studio on http://${host}:${port}`));
