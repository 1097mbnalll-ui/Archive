import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { getBuffer, getJson } from "./http";
import { projectDir } from "./paths";

// Image sourcing with provenance. Every asset carries where it came from, its
// licence and whether it is a real photograph/document or a generated
// illustration, so the film never passes a generated image off as a record.

export type ImageAsset = {
  id: string;
  file: string; // path under projects/
  origin: "commons" | "generated" | "upload" | "procedural";
  title: string;
  author?: string;
  license?: string;
  licenseUrl?: string;
  sourceUrl?: string;
  prompt?: string;
  /** Shown on screen: e.g. "صورة توضيحية مولّدة" or "تصوير: … — CC BY-SA". */
  credit: string;
  width: number;
  height: number;
  depth?: string | null;
  notes?: string;
};

export type Candidate = Omit<ImageAsset, "file" | "depth" | "id"> & { thumb: string; full: string; descriptionUrl: string };

const FREE = /^(public domain|pd|cc0|cc by(-sa)? [0-9.]+|cc-by(-sa)?-[0-9.]+|attribution|gfdl)/i;

type CommonsPage = {
  title: string;
  imageinfo?: {
    url: string;
    thumburl?: string;
    width: number;
    height: number;
    descriptionurl: string;
    extmetadata?: Record<string, { value: string }>;
  }[];
};

const strip = (html?: string) => (html ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

export const searchCommons = async (query: string, limit = 12, minWidth = 1800): Promise<Candidate[]> => {
  const url =
    "https://commons.wikimedia.org/w/api.php?" +
    new URLSearchParams({
      action: "query",
      format: "json",
      generator: "search",
      gsrnamespace: "6",
      gsrsearch: `${query} filetype:bitmap`,
      gsrlimit: String(limit * 2),
      prop: "imageinfo",
      iiprop: "url|size|extmetadata",
      iiurlwidth: "640",
    });
  const data = await getJson<{ query?: { pages: Record<string, CommonsPage> } }>(url);
  const pages = Object.values(data.query?.pages ?? {});
  const out: Candidate[] = [];
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    if (!ii || ii.width < minWidth) continue;
    const m = ii.extmetadata ?? {};
    const license = strip(m.LicenseShortName?.value);
    if (!FREE.test(license)) continue;
    const author = strip(m.Artist?.value) || undefined;
    out.push({
      origin: "commons",
      title: strip(m.ObjectName?.value) || p.title.replace(/^File:/, ""),
      author,
      license,
      licenseUrl: m.LicenseUrl?.value,
      sourceUrl: ii.descriptionurl,
      descriptionUrl: ii.descriptionurl,
      credit: `${author ? `${author} — ` : ""}${license} — Wikimedia Commons`,
      width: ii.width,
      height: ii.height,
      thumb: ii.thumburl ?? ii.url,
      full: ii.url,
      notes: strip(m.ImageDescription?.value).slice(0, 300),
    });
    if (out.length >= limit) break;
  }
  return out;
};

const manifestPath = (slug: string) => join(projectDir(slug), "assets", "images.json");

export const loadManifest = async (slug: string): Promise<ImageAsset[]> =>
  existsSync(manifestPath(slug)) ? JSON.parse(await readFile(manifestPath(slug), "utf8")) : [];

export const saveManifest = async (slug: string, assets: ImageAsset[]) => {
  await mkdir(join(projectDir(slug), "assets"), { recursive: true });
  await writeFile(manifestPath(slug), JSON.stringify(assets, null, 2));
};

/** Normalise any source image to a production master: sRGB JPEG, long edge <= 3840. */
export const storeImage = async (slug: string, id: string, input: Buffer, meta: Omit<ImageAsset, "id" | "file" | "width" | "height">) => {
  const dir = join(projectDir(slug), "assets", "images");
  await mkdir(dir, { recursive: true });
  const file = `${slug}/assets/images/${id}.jpg`;
  const info = await sharp(input, { limitInputPixels: 2e8 })
    .rotate()
    .resize(3840, 3840, { fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb")
    .jpeg({ quality: 92 })
    .toFile(join(dir, `${id}.jpg`));
  const asset: ImageAsset = { ...meta, id, file, width: info.width, height: info.height };
  const all = (await loadManifest(slug)).filter((a) => a.id !== id);
  all.push(asset);
  await saveManifest(slug, all);
  return asset;
};

/** Wikimedia asks tools to fetch its standard thumbnail widths, not originals. */
const commonsRendition = async (c: Candidate) => {
  const step = [3840, 1920, 1280].find((w) => c.width > w) ?? null;
  if (!step) return c.full;
  const title = decodeURIComponent(c.descriptionUrl.split("/wiki/")[1] ?? "");
  const url =
    "https://commons.wikimedia.org/w/api.php?" +
    new URLSearchParams({ action: "query", format: "json", titles: title, prop: "imageinfo", iiprop: "url", iiurlwidth: String(step) });
  const data = await getJson<{ query: { pages: Record<string, CommonsPage> } }>(url);
  return Object.values(data.query.pages)[0]?.imageinfo?.[0]?.thumburl ?? c.full;
};

export const importCommons = async (slug: string, id: string, c: Candidate) => {
  const buf = await getBuffer(await commonsRendition(c));
  const { thumb: _t, full: _f, descriptionUrl: _d, ...meta } = c;
  return storeImage(slug, id, buf, { ...meta, origin: "commons" });
};

/**
 * Generated illustration through OpenAI's image API. Needs a key for
 * api.openai.com (saved as a network secret for the environment, or
 * OPENAI_API_KEY locally). The result is always labelled as generated.
 */
export const generateImage = async (
  slug: string,
  id: string,
  prompt: string,
  opts: { size?: "1536x1024" | "1024x1024" | "1024x1536"; quality?: "low" | "medium" | "high"; model?: string } = {},
) => {
  const key = process.env.OPENAI_API_KEY ?? "proxy-injected";
  const res = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: opts.model ?? "gpt-image-1", prompt, size: opts.size ?? "1536x1024", quality: opts.quality ?? "high", n: 1 }),
  });
  if (!res.ok) throw new Error(`OpenAI image generation failed: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { data: { b64_json: string }[] };
  const buf = Buffer.from(data.data[0].b64_json, "base64");
  return storeImage(slug, id, buf, {
    origin: "generated",
    title: id,
    prompt,
    credit: "صورة توضيحية مولّدة",
    notes: "Generated illustration — not a historical record.",
  });
};
