import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

const base = (typeof window !== "undefined" && (window as unknown as { __STUDIO_ASSET_BASE__?: string }).__STUDIO_ASSET_BASE__) || "";
const url = (f: string) => (base ? `${base}/_shared/fonts/${f}` : staticFile(`_shared/fonts/${f}`));

const faces: [string, string, string][] = [
  ["Amiri", "amiri-arabic-400-normal.woff2", "400"],
  ["Amiri", "amiri-arabic-700-normal.woff2", "700"],
  ["Noto Naskh Arabic", "noto-naskh-arabic-arabic-400-normal.woff2", "400"],
  ["Noto Naskh Arabic", "noto-naskh-arabic-arabic-600-normal.woff2", "600"],
  ["Reem Kufi", "reem-kufi-arabic-500-normal.woff2", "500"],
  ["Reem Kufi", "reem-kufi-arabic-700-normal.woff2", "700"],
];

for (const [family, file, weight] of faces) {
  loadFont({ family, url: url(file), weight });
}
