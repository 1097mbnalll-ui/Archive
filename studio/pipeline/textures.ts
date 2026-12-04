import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { fbm, hash } from "../shared/noise";
import { SHARED } from "./paths";

// Paper is made, not downloaded: layered fibre noise, foxing stains and
// darkened, handled edges. Deterministic, so every render looks the same.

type Tone = { base: [number, number, number]; stain: [number, number, number]; edge: number };
const TONES: Record<string, Tone> = {
  parchment: { base: [222, 203, 166], stain: [150, 112, 70], edge: 0.42 },
  paper: { base: [231, 218, 190], stain: [165, 130, 85], edge: 0.3 },
};

export const makePaper = async (kind: keyof typeof TONES, width = 2600, height = 1640) => {
  const t = TONES[kind];
  const buf = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nx = x / width;
      const ny = y / height;
      const cloud = fbm(nx * 4, ny * 2.6, 5, 11); // uneven tone of the sheet
      const fibre = fbm(nx * 140, ny * 88, 3, 23); // fine mottling of the pulp
      const tooth = hash(x, y, 3) - 0.5; // paper grain
      const speck = hash(x, y, 7);
      const stains = Math.max(0, fbm(nx * 7, ny * 4.5, 4, 41) - 0.62) * 2.2; // foxing
      // rounded, irregular ageing towards the edges (superellipse distance, no seams)
      const ax = Math.abs(nx * 2 - 1);
      const ay = Math.abs(ny * 2 - 1);
      const r = Math.pow(Math.pow(ax, 7) + Math.pow(ay, 7), 1 / 7);
      const wobble = (fbm(nx * 6, ny * 6, 3, 59) - 0.5) * 0.12;
      const edge = Math.pow(Math.max(0, (r + wobble - 0.72) / 0.28), 2.4) * t.edge;
      let shade = 1 - (cloud - 0.5) * 0.18 - (fibre - 0.5) * 0.07 - tooth * 0.03 - edge - (speck > 0.9994 ? 0.22 : 0);
      shade = Math.max(0.35, shade);
      const i = (y * width + x) * 3;
      for (let c = 0; c < 3; c++) {
        const v = t.base[c] * shade * (1 - stains * 0.35) + t.stain[c] * stains * 0.35;
        buf[i + c] = Math.max(0, Math.min(255, v));
      }
    }
  }
  const dir = join(SHARED, "textures");
  await mkdir(dir, { recursive: true });
  const out = join(dir, `${kind}.jpg`);
  await sharp(buf, { raw: { width, height, channels: 3 } }).jpeg({ quality: 90 }).toFile(out);
  return out;
};

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const k of Object.keys(TONES)) console.log(await makePaper(k));
}
