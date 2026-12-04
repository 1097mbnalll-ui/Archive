import { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { fbm, mulberry32 } from "../../shared/noise";

// Wind-borne sand: fine particles carried by a gusting wind field. Particles
// are short streaks (their motion over one frame) so they read as movement,
// not as specks. Deterministic: position is a function of time only.
export const Dust: React.FC<{
  amount: number; // 0..1
  wind?: number; // px per second, positive = towards the left (RTL drift)
  color?: string;
  seed?: number;
}> = ({ amount, wind = 160, color = "232, 205, 160", seed = 1 }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const ref = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, width, height);
    const rand = mulberry32(seed * 1009);
    const count = Math.round(900 * amount);
    const t = frame / fps;
    for (let i = 0; i < count; i++) {
      const depth = 0.25 + rand() * 0.75; // nearer particles move faster, larger
      const x0 = rand() * width;
      const y0 = rand() * height;
      const phase = rand() * 100;
      const gust = 0.6 + 0.8 * fbm(t * 0.25 + phase * 0.01, depth * 3, 3, seed);
      const speed = wind * depth * gust;
      const wrapW = width + 200;
      const x = ((((x0 - t * speed) % wrapW) + wrapW) % wrapW) - 100;
      const y = y0 + Math.sin(t * 0.9 + phase) * 18 * depth + t * 6 * depth;
      const yy = ((y % height) + height) % height;
      const len = Math.max(1, (speed / fps) * 0.9);
      const alpha = (0.05 + 0.22 * depth) * Math.min(1, amount * 1.5);
      ctx.strokeStyle = `rgba(${color}, ${alpha})`;
      ctx.lineWidth = 0.6 + depth * 1.6;
      ctx.beginPath();
      ctx.moveTo(x, yy);
      ctx.lineTo(x + len, yy - len * 0.06);
      ctx.stroke();
    }
  }, [frame, fps, width, height, amount, wind, color, seed]);

  if (amount <= 0) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <canvas ref={ref} width={width} height={height} />
    </AbsoluteFill>
  );
};
