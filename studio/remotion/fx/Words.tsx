import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, cancelRender, continueRender, delayRender, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { mulberry32 } from "../../shared/noise";
import type { Identity } from "../identity";

// Words set into the picture as motion graphics.
// "sand": grains blown in on the wind gather, right to left as Arabic is
//         written, into the calligraphy; later the wind takes them again.
// "ink":  the word is laid down by a pen, right to left, the ink still wet.

export type PlacedWord = {
  text: string;
  gloss?: string;
  style: "sand" | "ink";
  tone?: "light" | "dark";
  x: number;
  y: number;
  size: number;
  at: number; // frame (relative to the shot) the word starts forming
  scatterAt: number; // frame the sand is blown away / the ink fades
};

type Grain = { tx: number; ty: number; sx: number; sy: number; delay: number; travel: number; leave: number; drift: number; speed: number };

const FORM_SPAN = 0.25; // s: right-most grains land this much before the left-most
const fontSpec = (size: number, family: string) => `700 ${size}px "${family}"`;

const useGrains = (w: PlacedWord, family: string, width: number, height: number) => {
  const [grains, setGrains] = useState<Grain[] | null>(null);
  const [handle] = useState(() => delayRender(`sand word ${w.text}`));
  useEffect(() => {
    if (w.style !== "sand") {
      continueRender(handle);
      return;
    }
    let cancelled = false;
    document.fonts
      .load(fontSpec(w.size, family), w.text)
      .then(() => {
        if (cancelled) return;
        const c = document.createElement("canvas");
        c.width = width;
        c.height = height;
        const ctx = c.getContext("2d")!;
        ctx.font = fontSpec(w.size, family);
        ctx.direction = "rtl";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#fff";
        ctx.fillText(w.text, w.x * width, w.y * height);
        const data = ctx.getImageData(0, 0, width, height).data;
        const pts: [number, number][] = [];
        const step = Math.max(2, Math.round(w.size / 70));
        let minX = width;
        let maxX = 0;
        for (let y = 0; y < height; y += step) {
          for (let x = 0; x < width; x += step) {
            if (data[(y * width + x) * 4 + 3] > 120) {
              pts.push([x, y]);
              minX = Math.min(minX, x);
              maxX = Math.max(maxX, x);
            }
          }
        }
        const rand = mulberry32(w.text.length * 131 + Math.round(w.x * 1000));
        const span = Math.max(1, maxX - minX);
        const out = pts.map(([tx, ty]) => {
          const fromRight = (maxX - tx) / span; // 0 at the right edge
          return {
            tx,
            ty,
            sx: tx + 260 + rand() * 820,
            sy: ty + (rand() - 0.5) * 220,
            delay: fromRight * FORM_SPAN + rand() * 0.15,
            travel: 0.35 + rand() * 0.3,
            leave: fromRight * 0.35 + rand() * 0.25,
            drift: (rand() - 0.5) * 2,
            speed: 500 + rand() * 900,
          };
        });
        setGrains(out);
        continueRender(handle);
      })
      .catch((e) => cancelRender(e));
    return () => {
      cancelled = true;
    };
  }, [w.text, w.size, w.x, w.y, w.style, family, width, height, handle]);
  return grains;
};

const SandWord: React.FC<{ w: PlacedWord; identity: Identity }> = ({ w, identity }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const family = identity.fonts.manuscript;
  const grains = useGrains(w, family, width, height);
  const ref = useRef<HTMLCanvasElement>(null);
  const dark = w.tone === "dark";
  const rgb = dark ? "52, 36, 24" : "236, 214, 172";
  const t = (frame - w.at) / fps; // seconds since the word began forming
  const ts = (frame - w.scatterAt) / fps; // seconds since the wind took it
  const formed = FORM_SPAN + 0.15 + 0.65; // s until the last grain has landed

  useLayoutEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx || !grains) return;
    ctx.clearRect(0, 0, width, height);
    if (t < 0) return;
    // the crisp letterform settles in under the grains once they have landed
    const crisp = interpolate(t, [formed - 0.55, formed + 0.25], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) *
      interpolate(ts, [0, 0.35], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    if (crisp > 0) {
      ctx.save();
      ctx.font = fontSpec(w.size, family);
      ctx.direction = "rtl";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      // a wide soft halo, then a tight one, so the word holds on busy ground
      ctx.fillStyle = `rgba(${rgb}, ${0.95 * crisp})`;
      ctx.shadowColor = dark ? `rgba(255,246,228,${0.4 * crisp})` : `rgba(10,6,3,${0.7 * crisp})`;
      ctx.shadowBlur = 26;
      ctx.fillText(w.text, w.x * width, w.y * height);
      ctx.shadowColor = dark ? `rgba(255,246,228,${0.3 * crisp})` : `rgba(10,6,3,${0.55 * crisp})`;
      ctx.shadowBlur = 6;
      ctx.fillText(w.text, w.x * width, w.y * height);
      ctx.restore();
    }
    for (const g of grains) {
      const p = Math.min(1, Math.max(0, (t - g.delay) / g.travel));
      if (p <= 0) continue;
      const e = Easing.bezier(0.16, 0.7, 0.3, 1)(p);
      let x = g.sx + (g.tx - g.sx) * e;
      let y = g.sy + (g.ty - g.sy) * e - Math.sin(p * Math.PI) * 26 * g.drift;
      let alpha = p < 1 ? 0.35 + 0.5 * p : 0.85 - 0.55 * crisp;
      let len = p < 1 ? (1 - e) * 22 + 1 : 0;
      const lt = ts - g.leave;
      if (lt > 0) {
        // carried off to the left, rising a little, thinning out
        x -= lt * g.speed;
        y += -lt * 40 + Math.sin(lt * 5 + g.drift * 3) * 10 * lt;
        alpha *= Math.max(0, 1 - lt / 0.9);
        len = Math.min(24, lt * 30);
      }
      if (alpha <= 0.01) continue;
      ctx.fillStyle = `rgba(${rgb}, ${alpha})`;
      if (len > 1.2) {
        ctx.strokeStyle = `rgba(${rgb}, ${alpha * 0.8})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + len, y + len * 0.04);
        ctx.stroke();
      } else ctx.fillRect(x - 0.8, y - 0.8, 1.7, 1.7);
    }
  }, [grains, t, ts, width, height, w, family, rgb, dark, formed]);

  const gloss = Math.min(
    interpolate(t, [formed - 0.1, formed + 0.6], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
    interpolate(ts, [0, 0.4], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
  );
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <canvas ref={ref} width={width} height={height} />
      {w.gloss ? <Gloss w={w} identity={identity} opacity={gloss} /> : null}
    </AbsoluteFill>
  );
};

const Gloss: React.FC<{ w: PlacedWord; identity: Identity; opacity: number }> = ({ w, identity, opacity }) => {
  const dark = w.tone === "dark";
  return (
    <div
      dir="rtl"
      lang="ar"
      style={{
        position: "absolute",
        left: 0,
        width: "100%",
        top: w.y * 1080 + w.size * 0.62,
        transform: `translateX(${(w.x - 0.5) * 100}%)`,
        textAlign: "center",
        fontFamily: identity.fonts.text,
        fontSize: Math.round(Math.max(30, w.size * 0.22)),
        color: dark ? identity.palette.ink : identity.palette.text,
        opacity: opacity * 0.9,
        filter: `blur(${(1 - opacity) * 4}px)`,
        textShadow: dark ? "0 0 10px rgba(255,248,235,0.5)" : "0 1px 10px rgba(10,8,6,0.75)",
        letterSpacing: 0.5,
      }}
    >
      {w.gloss}
    </div>
  );
};

/** Text laid down by a pen from right to left, edges still wet. Shared by words and titles. */
export const InkText: React.FC<{
  text: string;
  at: number;
  seconds: number;
  fadeAt?: number;
  size: number;
  family: string;
  color: string;
  weight?: number;
  style?: React.CSSProperties;
}> = ({ text, at, seconds, fadeAt, size, family, color, weight = 700, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = interpolate(frame, [at, at + seconds * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.4, 0, 0.6, 1) });
  const out = fadeAt === undefined ? 1 : interpolate(frame, [fadeAt, fadeAt + 0.6 * fps], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const wet = interpolate(frame, [at + seconds * fps * 0.6, at + seconds * fps + 0.8 * fps], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  if (p <= 0) return null;
  // the pen moves right to left; a soft, fibrous edge follows it
  const edge = p * 112 - 6;
  const mask = `linear-gradient(to left, #000 ${edge - 6}%, rgba(0,0,0,0.55) ${edge - 1}%, transparent ${edge + 4}%)`;
  return (
    <div
      dir="rtl"
      lang="ar"
      style={{
        fontFamily: family,
        fontWeight: weight,
        fontSize: size,
        lineHeight: 1.3,
        color,
        opacity: out,
        maskImage: mask,
        WebkitMaskImage: mask,
        // wet ink spreads a hair into the fibres, then dries matt
        textShadow: `0 0 ${(0.6 + wet * 1.8).toFixed(2)}px ${color}`,
        filter: `blur(${(wet * 0.5).toFixed(2)}px)`,
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {text}
    </div>
  );
};

const InkWord: React.FC<{ w: PlacedWord; identity: Identity }> = ({ w, identity }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const gloss = Math.min(
    interpolate(frame, [w.at + 1.0 * fps, w.at + 1.6 * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
    interpolate(frame, [w.scatterAt, w.scatterAt + 0.6 * fps], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
  );
  const color = w.tone === "light" ? identity.palette.text : identity.palette.inkFresh;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={{ position: "absolute", left: 0, width: "100%", top: w.y * 1080 - w.size * 0.65, display: "flex", justifyContent: "center", transform: `translateX(${(w.x - 0.5) * 100}%)` }}>
        <InkText text={w.text} at={w.at} seconds={1.0} fadeAt={w.scatterAt} size={w.size} family={identity.fonts.manuscript} color={color} />
      </div>
      {w.gloss ? <Gloss w={{ ...w, tone: w.tone ?? "dark" }} identity={identity} opacity={gloss} /> : null}
    </AbsoluteFill>
  );
};

export const WordsLayer: React.FC<{ words: PlacedWord[]; identity: Identity }> = ({ words, identity }) => {
  const list = useMemo(() => words, [words]);
  return (
    <>
      {list.map((w, i) => (w.style === "sand" ? <SandWord key={i} w={w} identity={identity} /> : <InkWord key={i} w={w} identity={identity} />))}
    </>
  );
};
