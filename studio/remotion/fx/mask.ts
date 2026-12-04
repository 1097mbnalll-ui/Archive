import { fbm } from "../../shared/noise";

// Organic reveal masks for transitions. The mask is computed at low resolution
// and scaled up; the soft threshold band keeps edges feathered at any size.
const W = 320;
const H = 180;
const fields = new Map<string, Float32Array>();

const field = (kind: "ink" | "dust", seed: number): Float32Array => {
  const key = `${kind}-${seed}`;
  const cached = fields.get(key);
  if (cached) return cached;
  const f = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const nx = x / W;
      const ny = y / H;
      const n = fbm(nx * 6, ny * 6 * (H / W) * 1.8, 5, seed);
      let v: number;
      if (kind === "ink") {
        // ink blooms out from a point right of centre, edges feathered by fibres
        const dx = (nx - 0.58) * (W / H);
        const dy = ny - 0.5;
        v = Math.sqrt(dx * dx + dy * dy) / 1.05 + (n - 0.5) * 0.55;
      } else {
        // a gust sweeping from right to left, torn by turbulence
        v = (1 - nx) * 0.85 + (n - 0.5) * 0.5 + Math.abs(ny - 0.5) * 0.12;
      }
      f[y * W + x] = v;
    }
  }
  fields.set(key, f);
  return f;
};

let canvas: HTMLCanvasElement | null = null;

export const maskDataUrl = (kind: "ink" | "dust", progress: number, seed = 3): string => {
  if (typeof document === "undefined") return "";
  canvas = canvas ?? document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(W, H);
  const f = field(kind, seed);
  const edge = 0.08;
  const level = -0.25 + progress * 1.45;
  for (let i = 0; i < f.length; i++) {
    const a = Math.min(1, Math.max(0, (level - f[i]) / edge + 0.5));
    img.data[i * 4] = 255;
    img.data[i * 4 + 1] = 255;
    img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = Math.round(a * 255);
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
};
