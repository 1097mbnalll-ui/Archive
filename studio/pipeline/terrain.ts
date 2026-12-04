import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { fbm } from "../shared/noise";
import { CACHE, SHARED } from "./paths";

// Real relief, period-appropriate cartography. Elevation comes from the public
// AWS Terrain Tiles (Terrarium encoding, Mapzen/SRTM-derived). We reproject to
// an equirectangular plate, shade it with a low western sun, and lay it on
// paper. No modern borders, roads or names: places are added per shot.

export type Bounds = { west: number; south: number; east: number; north: number };

const TILE = 256;
const tileUrl = (z: number, x: number, y: number) =>
  `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;

const lon2x = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z;
const lat2y = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
};

const fetchTile = async (z: number, x: number, y: number): Promise<Buffer> => {
  const dir = join(CACHE, "terrain", String(z), String(x));
  const file = join(dir, `${y}.png`);
  if (existsSync(file)) return readFile(file);
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(tileUrl(z, x, y));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      await mkdir(dir, { recursive: true });
      await writeFile(file, buf);
      return buf;
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  throw new Error("unreachable");
};

/** Elevation sampler over a mosaic of tiles at zoom z. */
const loadElevation = async (b: Bounds, z: number) => {
  const x0 = Math.floor(lon2x(b.west, z));
  const x1 = Math.floor(lon2x(b.east, z));
  const y0 = Math.floor(lat2y(b.north, z));
  const y1 = Math.floor(lat2y(b.south, z));
  const cols = x1 - x0 + 1;
  const rows = y1 - y0 + 1;
  const W = cols * TILE;
  const H = rows * TILE;
  const elev = new Float32Array(W * H);
  const jobs: [number, number][] = [];
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) jobs.push([tx, ty]);
  let done = 0;
  const worker = async () => {
    while (jobs.length) {
      const [tx, ty] = jobs.shift()!;
      const png = await fetchTile(z, tx, ty);
      const { data } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const ox = (tx - x0) * TILE;
      const oy = (ty - y0) * TILE;
      for (let j = 0; j < TILE; j++)
        for (let i = 0; i < TILE; i++) {
          const k = (j * TILE + i) * 3;
          elev[(oy + j) * W + ox + i] = data[k] * 256 + data[k + 1] + data[k + 2] / 256 - 32768;
        }
      done++;
      if (done % 40 === 0) console.log(`  tiles ${done}`);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return (lon: number, lat: number) => {
    const fx = (lon2x(lon, z) - x0) * TILE;
    const fy = (lat2y(lat, z) - y0) * TILE;
    const ix = Math.max(0, Math.min(W - 2, Math.floor(fx)));
    const iy = Math.max(0, Math.min(H - 2, Math.floor(fy)));
    const ax = fx - ix;
    const ay = fy - iy;
    const e = (x: number, y: number) => elev[y * W + x];
    return (e(ix, iy) * (1 - ax) + e(ix + 1, iy) * ax) * (1 - ay) + (e(ix, iy + 1) * (1 - ax) + e(ix + 1, iy + 1) * ax) * ay;
  };
};

type RGB = [number, number, number];
const ramp: [number, RGB][] = [
  [-1, [214, 196, 158]],
  [150, [218, 197, 155]],
  [600, [203, 172, 124]],
  [1200, [176, 136, 92]],
  [2000, [140, 101, 68]],
  [3000, [112, 80, 56]],
];
const landColor = (h: number): RGB => {
  for (let i = 1; i < ramp.length; i++) {
    if (h <= ramp[i][0]) {
      const t = (h - ramp[i - 1][0]) / (ramp[i][0] - ramp[i - 1][0]);
      const a = ramp[i - 1][1];
      const b = ramp[i][1];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
  }
  return ramp[ramp.length - 1][1];
};
const SEA: RGB = [58, 70, 72];
const SEA_NEAR: RGB = [104, 114, 108];

export const makeReliefPlate = async (name: string, b: Bounds, width: number, zoom = 8) => {
  const midLat = ((b.north + b.south) / 2) * (Math.PI / 180);
  const height = Math.round((width * (b.north - b.south)) / ((b.east - b.west) * Math.cos(midLat)));
  console.log(`relief ${name}: ${width}x${height}, tiles z${zoom}`);
  const sample = await loadElevation(b, zoom);

  const h = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const lat = b.north - ((y + 0.5) / height) * (b.north - b.south);
    for (let x = 0; x < width; x++) {
      const lon = b.west + ((x + 0.5) / width) * (b.east - b.west);
      h[y * width + x] = sample(lon, lat);
    }
  }

  // sea mask, blurred, gives a soft engraved halo along the coast
  const mask = Buffer.alloc(width * height);
  for (let i = 0; i < h.length; i++) mask[i] = h[i] <= 0 ? 0 : 255;
  const near = await sharp(mask, { raw: { width, height, channels: 1 } }).blur(width / 260).raw().toBuffer();

  // metres per pixel, for a physically scaled slope
  const mppX = ((b.east - b.west) / width) * 111320 * Math.cos(midLat);
  const mppY = ((b.north - b.south) / height) * 110540;
  const exaggeration = 4.5;
  const az = (315 * Math.PI) / 180;
  const alt = (38 * Math.PI) / 180;
  const lx = Math.sin(az) * Math.cos(alt);
  const ly = -Math.cos(az) * Math.cos(alt);
  const lz = Math.sin(alt);

  const out = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const e = h[i];
      const k = i * 3;
      const grain = (fbm(x / 9, y / 9, 2, 5) - 0.5) * 10;
      if (e <= 0) {
        const t = Math.min(1, near[i] / 255) ** 1.6;
        for (let c = 0; c < 3; c++) out[k + c] = SEA[c] + (SEA_NEAR[c] - SEA[c]) * t + grain;
        continue;
      }
      const xl = h[y * width + Math.max(0, x - 1)];
      const xr = h[y * width + Math.min(width - 1, x + 1)];
      const yu = h[Math.max(0, y - 1) * width + x];
      const yd = h[Math.min(height - 1, y + 1) * width + x];
      const dzdx = ((xr - xl) / (2 * mppX)) * exaggeration;
      const dzdy = ((yd - yu) / (2 * mppY)) * exaggeration;
      const n = 1 / Math.sqrt(dzdx * dzdx + dzdy * dzdy + 1);
      const shade = (-dzdx * lx - dzdy * ly + lz) * n; // 0..1, ~sin(alt) on flat ground
      const s = 0.62 + (shade - lz) * 1.35 + 0.38 * lz;
      const col = landColor(e);
      for (let c = 0; c < 3; c++) out[k + c] = Math.max(0, Math.min(255, col[c] * Math.max(0.35, Math.min(1.3, s)) + grain));
    }
  }

  // coastline in ink
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      if (h[i] > 0 && (h[i - 1] <= 0 || h[i + 1] <= 0 || h[i - width] <= 0 || h[i + width] <= 0)) {
        const k = i * 3;
        out[k] = 52;
        out[k + 1] = 40;
        out[k + 2] = 30;
      }
    }

  const paper = await sharp(join(SHARED, "textures", "paper.jpg")).resize(width, height, { fit: "fill" }).raw().toBuffer();
  for (let i = 0; i < out.length; i++) out[i] = Math.round((out[i] * (paper[i] / 255)) * 1.12 > 255 ? 255 : out[i] * (paper[i] / 255) * 1.12);

  const dir = join(SHARED, "maps");
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${name}.jpg`);
  await sharp(out, { raw: { width, height, channels: 3 } }).jpeg({ quality: 88 }).toFile(file);
  const meta = { plate: `_shared/maps/${name}.jpg`, plateSize: { width, height }, bounds: b, source: "AWS Terrain Tiles (Terrarium), SRTM-derived" };
  await writeFile(join(dir, `${name}.json`), JSON.stringify(meta, null, 2));
  console.log(`  wrote ${file}`);
  return meta;
};

if (import.meta.url === `file://${process.argv[1]}`) {
  await makeReliefPlate("arabia-west", { west: 33.5, south: 12.0, east: 50.0, north: 31.0 }, 3600, 7);
}
