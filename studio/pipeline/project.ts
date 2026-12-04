import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { resolveProject } from "../shared/timeline";
import type { ProjectMeta, ResolvedProject, Scenes, Script, VoiceTake } from "../shared/types";
import { PROJECTS, projectDir } from "./paths";

// A project is a folder of small JSON files, one per stage, so each stage can
// be edited and regenerated on its own.

const read = async <T>(slug: string, name: string, fallback: T): Promise<T> => {
  const f = join(projectDir(slug), name);
  return existsSync(f) ? (JSON.parse(await readFile(f, "utf8")) as T) : fallback;
};

const write = async (slug: string, name: string, data: unknown) => {
  await mkdir(projectDir(slug), { recursive: true });
  await writeFile(join(projectDir(slug), name), JSON.stringify(data, null, 2) + "\n");
};

export const loadMeta = (slug: string) => read<ProjectMeta | null>(slug, "project.json", null);
export const saveMeta = (slug: string, m: ProjectMeta) => write(slug, "project.json", { ...m, updatedAt: new Date().toISOString() });
export const loadScript = (slug: string) => read<Script>(slug, "script.json", { paragraphs: [] });
export const saveScript = (slug: string, s: Script) => write(slug, "script.json", s);
export const loadScenes = (slug: string) => read<Scenes>(slug, "scenes.json", { scenes: [] });
export const saveScenes = (slug: string, s: Scenes) => write(slug, "scenes.json", s);
export const loadResearch = (slug: string) => read<Record<string, unknown>>(slug, "research.json", {});
export const saveResearch = (slug: string, r: unknown) => write(slug, "research.json", r);

export const loadTakes = async (slug: string): Promise<Record<string, VoiceTake>> => {
  const dir = join(projectDir(slug), "audio", "vo");
  if (!existsSync(dir)) return {};
  const takes: Record<string, VoiceTake> = {};
  for (const f of await readdir(dir)) {
    if (!f.endsWith(".json")) continue;
    const t = JSON.parse(await readFile(join(dir, f), "utf8")) as VoiceTake;
    takes[t.paragraphId] = t;
  }
  return takes;
};

export const ambienceFile = (slug: string) => {
  const rel = `${slug}/audio/ambience/bed.wav`;
  return existsSync(join(PROJECTS, rel)) ? rel : null;
};

/** Resolve the whole film to concrete frames and write resolved.json for the renderer. */
export const resolve = async (slug: string, assetBase = ""): Promise<ResolvedProject> => {
  const meta = await loadMeta(slug);
  if (!meta) throw new Error(`No project ${slug}`);
  const [script, scenes, takes] = await Promise.all([loadScript(slug), loadScenes(slug), loadTakes(slug)]);
  // a take whose text changed since it was recorded is stale: fall back to estimated timing
  const { takeHash } = await import("./voice");
  const fresh: Record<string, VoiceTake> = {};
  for (const p of script.paragraphs) {
    const t = takes[p.id];
    if (t && t.hash === takeHash(p.text, meta)) fresh[p.id] = t;
  }
  const rp = resolveProject(meta, script, scenes, fresh, assetBase);
  if (!assetBase) await write(slug, "resolved.json", rp);
  return rp;
};

export const listProjects = async () => {
  const out: ProjectMeta[] = [];
  for (const d of await readdir(PROJECTS)) {
    if (d.startsWith("_")) continue;
    const m = await loadMeta(d);
    if (m) out.push(m);
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
};

export const createProject = async (title: string, opts: Partial<ProjectMeta> = {}): Promise<ProjectMeta> => {
  const base =
    title
      .normalize("NFKD")
      .replace(/[ً-ٰٟ]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase()
      .slice(0, 48) || "project";
  let slug = base;
  for (let i = 2; existsSync(projectDir(slug)); i++) slug = `${base}-${i}`;
  const now = new Date().toISOString();
  const meta: ProjectMeta = {
    slug,
    title,
    targetSeconds: 120,
    width: 1920,
    height: 1080,
    fps: 30,
    identity: "nahd",
    voice: { provider: "elevenlabs", voiceId: "", modelId: "eleven_multilingual_v2", stability: 0.5, similarity: 0.8, style: 0.15, speed: 0.92 },
    music: { enabled: false, file: null, volume: 0.25 },
    ambience: { enabled: true, volume: 0.35 },
    createdAt: now,
    updatedAt: now,
    ...opts,
  };
  await write(slug, "project.json", meta);
  await write(slug, "script.json", { paragraphs: [] });
  await write(slug, "scenes.json", { scenes: [] });
  await write(slug, "research.json", { topic: title, sources: [], claims: [], texts: [], isnad: [], glossary: [], places: [] });
  return meta;
};
