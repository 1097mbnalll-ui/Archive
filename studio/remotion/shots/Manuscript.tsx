import { AbsoluteFill, Easing, Img, interpolate, interpolateColors, useCurrentFrame, useVideoConfig } from "remotion";
import type { CameraMove } from "../../shared/types";
import { fbm } from "../../shared/noise";
import { useAsset } from "../assets";
import { cameraAt, progressOf } from "../camera";
import type { Identity } from "../identity";

// A page that is read rather than displayed. The camera travels over a
// physical sheet; when the narrator reaches a rare word, a scholar's hand
// underlines it and writes its meaning in the margin.

const PAGE_W = 2600;
const PAGE_H = 1640;

const stripMarks = (s: string) => s.replace(/[ً-ٰٟـ«»،؛.:!؟"]/g, "");

type Highlight = { word: string; gloss?: string; at: number };

const Underline: React.FC<{ progress: number; color: string; seed: number }> = ({ progress, color, seed }) => {
  // a slightly irregular hand stroke under the word
  const pts = Array.from({ length: 9 }, (_, i) => {
    const x = 100 - i * 12.5;
    const y = 8 + (fbm(i * 0.7, seed, 2, seed) - 0.5) * 6 + i * 0.3;
    return `${i === 0 ? "M" : "L"}${x},${y}`;
  }).join(" ");
  return (
    <svg
      viewBox="0 0 100 16"
      preserveAspectRatio="none"
      style={{ position: "absolute", left: "-4%", right: "-4%", width: "108%", bottom: "-0.12em", height: "0.32em", overflow: "visible" }}
    >
      <path
        d={pts}
        pathLength={1}
        fill="none"
        stroke={color}
        strokeWidth={3.2}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        strokeDasharray={`${progress} 1`}
        style={{ opacity: 0.9 }}
      />
    </svg>
  );
};

export const Manuscript: React.FC<{
  lines: string[];
  highlights: Highlight[];
  source?: string;
  camera: CameraMove;
  paper: "parchment" | "paper";
  reveal: "present" | "write";
  writeFrames: number;
  durationInFrames: number;
  identity: Identity;
}> = ({ lines, highlights, source, camera, paper, reveal, writeFrames, durationInFrames, identity }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const asset = useAsset();
  const { palette, fonts } = identity;

  const p = progressOf(frame, durationInFrames, camera.easing);
  const cam = cameraAt(camera, p);
  const base = width / PAGE_W;
  const scale = base * cam.zoom;
  const tx = width / 2 - cam.x * PAGE_W * scale;
  const ty = height / 2 - cam.y * PAGE_H * scale;

  const words = lines.map((l) => l.split(/\s+/).filter(Boolean));
  const total = words.reduce((n, l) => n + l.length, 0);
  const used = new Set<number>();
  let k = 0;

  const glosses = highlights
    .filter((h) => h.gloss)
    .map((h) => ({ ...h, q: interpolate(frame, [h.at + 0.3 * fps, h.at + 1.6 * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }));

  return (
    <AbsoluteFill style={{ backgroundColor: palette.night, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          width: PAGE_W,
          height: PAGE_H,
          transformOrigin: "0 0",
          transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
        }}
      >
        <Img
          src={asset(`_shared/textures/${paper}.jpg`)}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
        />
        {/* text (right) and margin glosses (left), centred on the page; every
            gloss keeps its slot from the start so nothing moves when one appears */}
        <div
          dir="rtl"
          style={{
            position: "absolute",
            top: 120,
            bottom: 260,
            left: 120,
            right: 230,
            display: "flex",
            alignItems: "center",
            justifyContent: glosses.length ? "space-between" : "center",
          }}
        >
        <div
          dir="rtl"
          lang="ar"
          style={{
            width: glosses.length ? 1640 : "auto",
            maxWidth: 2000,
            fontFamily: fonts.manuscript,
            fontSize: 76,
            lineHeight: 1.95,
            color: palette.ink,
            textAlign: "justify",
            textAlignLast: "right",
            filter: "blur(0.35px)",
          }}
        >
          {words.map((line, li) => (
            <div key={li}>
              {line.map((w, wi) => {
                const idx = k++;
                const writeAt = (idx / Math.max(1, total)) * writeFrames;
                const q =
                  reveal === "write"
                    ? interpolate(frame, [writeAt, writeAt + Math.max(4, (writeFrames / total) * 1.6)], [0, 1], {
                        extrapolateLeft: "clamp",
                        extrapolateRight: "clamp",
                        easing: Easing.out(Easing.quad),
                      })
                    : 1;
                const hIndex = highlights.findIndex((h, hi) => !used.has(hi) && stripMarks(h.word) === stripMarks(w));
                const h = hIndex >= 0 ? highlights[hIndex] : undefined;
                if (hIndex >= 0) used.add(hIndex);
                const hq = h ? interpolate(frame, [h.at, h.at + 0.7 * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.quad) }) : 0;
                const age = 0.8 + 0.2 * fbm(idx * 0.37, li * 0.9, 3, 5);
                const fresh = reveal === "write" ? interpolate(frame, [writeAt, writeAt + 1.2 * fps], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;
                return (
                  <span
                    key={wi}
                    style={{
                      display: "inline-block",
                      position: "relative",
                      marginInline: "0.13em",
                      opacity: age,
                      color: interpolateColors(fresh, [0, 1], [palette.ink, palette.inkFresh]),
                      clipPath: q < 1 ? `inset(-30% 0 -30% ${(1 - q) * 100}%)` : undefined,
                    }}
                  >
                    {w}
                    {h ? <Underline progress={hq} color={palette.annotation} seed={idx} /> : null}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
        {glosses.length ? (
        <div
          dir="rtl"
          lang="ar"
          style={{ width: 560, display: "flex", flexDirection: "column", gap: 38 }}
        >
          {glosses.map((g, i) => (
            <div
              key={i}
              style={{
                clipPath: `inset(-20% 0 -20% ${(1 - g.q) * 100}%)`,
                fontFamily: fonts.text,
                fontSize: 40,
                lineHeight: 1.6,
                color: palette.ink,
                borderRight: `3px solid ${palette.annotation}`,
                paddingRight: 22,
              }}
            >
              <span style={{ fontFamily: fonts.manuscript, fontWeight: 700, fontSize: 50, color: palette.annotation }}>{g.word}</span>
              <span>: {g.gloss}</span>
            </div>
          ))}
        </div>
        ) : null}
        </div>
        {source ? (
          <div
            dir="rtl"
            lang="ar"
            style={{ position: "absolute", right: 230, bottom: 120, fontFamily: fonts.text, fontSize: 36, color: palette.clay, opacity: 0.85 }}
          >
            {source}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
