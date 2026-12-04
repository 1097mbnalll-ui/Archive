import { join } from "node:path";
import sharp from "sharp";
import { loadManifest, saveManifest } from "./images";
import { PROJECTS } from "./paths";

// Monocular depth (Depth Anything V2, small) on the CPU. The map is smoothed
// slightly so the parallax bends surfaces instead of tearing at edges.

let estimator: ((img: unknown) => Promise<{ depth: { data: Uint8Array; width: number; height: number } }>) | null = null;

const getEstimator = async () => {
  if (estimator) return estimator;
  const { pipeline, env } = await import("@huggingface/transformers");
  env.cacheDir = join(PROJECTS, "..", ".cache", "models");
  estimator = (await pipeline("depth-estimation", "onnx-community/depth-anything-v2-small", { dtype: "fp32" })) as unknown as typeof estimator;
  return estimator!;
};

export const estimateDepth = async (imagePath: string, outPath: string) => {
  const { RawImage } = await import("@huggingface/transformers");
  const est = await getEstimator();
  const meta = await sharp(imagePath).metadata();
  // the model works at ~518px; feed a moderate size, upsample the result
  const small = await sharp(imagePath).resize(1024, 1024, { fit: "inside" }).png().toBuffer();
  const img = await RawImage.fromBlob(new Blob([new Uint8Array(small)]));
  const { depth } = await est(img);
  await sharp(Buffer.from(depth.data), { raw: { width: depth.width, height: depth.height, channels: 1 } })
    .resize(meta.width, meta.height, { kernel: "lanczos3" })
    .blur(Math.max(1, (meta.width ?? 2000) / 900))
    .normalise()
    .png()
    .toFile(outPath);
  return outPath;
};

export const depthForProject = async (slug: string, ids?: string[]) => {
  const assets = await loadManifest(slug);
  for (const a of assets) {
    if (ids && !ids.includes(a.id)) continue;
    const src = join(PROJECTS, a.file);
    const rel = a.file.replace(/\.jpg$/, ".depth.png");
    console.log(`depth ${a.id}`);
    await estimateDepth(src, join(PROJECTS, rel));
    a.depth = rel;
  }
  await saveManifest(slug, assets);
};
