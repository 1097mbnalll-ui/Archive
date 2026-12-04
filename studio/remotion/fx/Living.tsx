import { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { fbm } from "../../shared/noise";
import type { ShotFx } from "../../shared/types";
import { Dust } from "./Dust";

// The air of a shot: what moves in front of and around the picture. A gust
// can shake the frame, a focus pull can bring the image out of softness,
// haze drifts low, a band of light crosses, sand is carried on the wind.

const HazeLayer: React.FC<{ amount: number; seed: number }> = ({ amount, seed }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const { width: w, height: h } = c;
    const img = ctx.createImageData(w, h);
    const t = frame / fps;
    for (let y = 0; y < h; y++) {
      // haze lies low: densest in the lower half, thinning upwards
      const lift = Math.min(1, Math.max(0, (y / h - 0.25) / 0.6));
      for (let x = 0; x < w; x++) {
        const n = fbm(x / 26 + t * 0.09, y / 14 - t * 0.012, 4, seed);
        const a = Math.max(0, n - 0.42) * 2.1 * lift * amount;
        const i = (y * w + x) * 4;
        img.data[i] = 226;
        img.data[i + 1] = 214;
        img.data[i + 2] = 192;
        img.data[i + 3] = Math.min(255, a * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [frame, fps, amount, seed]);
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <canvas ref={ref} width={160} height={90} style={{ width: "100%", height: "100%", filter: "blur(6px)" }} />
    </AbsoluteFill>
  );
};

/** Wraps the picture (shake, focus) and lays the air over it (haze, light, sand). */
export const Living: React.FC<{ fx?: ShotFx; durationInFrames: number; seed: number; children: React.ReactNode }> = ({
  fx,
  durationInFrames,
  seed,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!fx) return <AbsoluteFill>{children}</AbsoluteFill>;
  const t = frame / fps;
  const p = interpolate(frame, [0, Math.max(1, durationInFrames)], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  // hand-held tremor that comes in gusts, not a constant jitter
  let transform: string | undefined;
  if (fx.shake) {
    const gust = Math.max(0, fbm(t * 0.7, 3.1, 2, seed) - 0.35) * 2.2;
    const dx = (fbm(t * 3.2, 0.5, 3, seed + 1) - 0.5) * 2 * fx.shake * gust;
    const dy = (fbm(t * 2.9, 7.5, 3, seed + 2) - 0.5) * 2 * fx.shake * gust;
    const r = (fbm(t * 2.1, 4.4, 2, seed + 3) - 0.5) * 0.3 * gust;
    transform = `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) rotate(${r.toFixed(3)}deg) scale(${1 + fx.shake / 600})`;
  }
  const fp = fx.focus?.seconds ? Math.min(1, frame / (fx.focus.seconds * fps)) : p;
  const blur = fx.focus ? fx.focus.from + (fx.focus.to - fx.focus.from) * (fp * fp * (3 - 2 * fp)) : 0;

  const light = fx.light;
  const lx = light ? (light.from + (light.to - light.from) * p) * 100 : 0;

  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ transform, filter: blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : undefined }}>{children}</AbsoluteFill>
      {fx.haze ? <HazeLayer amount={fx.haze} seed={seed} /> : null}
      {light ? (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            mixBlendMode: "soft-light",
            opacity: light.strength,
            background: `radial-gradient(ellipse 38% 90% at ${lx}% 40%, rgba(255,236,200,0.9), rgba(255,236,200,0) 70%)`,
          }}
        />
      ) : null}
      {fx.sand ? <Dust amount={fx.sand} wind={fx.wind ?? 160} seed={seed} /> : null}
    </AbsoluteFill>
  );
};
