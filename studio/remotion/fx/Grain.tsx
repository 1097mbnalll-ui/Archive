import { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { mulberry32 } from "../../shared/noise";

// Film grain: fresh luminance noise each frame at half resolution, laid over
// the image with soft-light so it textures midtones without greying blacks.
export const Grain: React.FC<{ strength: number }> = ({ strength }) => {
  const frame = useCurrentFrame();
  const ref = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { width, height } = canvas;
    const img = ctx.createImageData(width, height);
    const rand = mulberry32(frame * 7919 + 13);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 128 + (rand() + rand() + rand() - 1.5) * 90;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, [frame]);

  if (strength <= 0) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: "none", mixBlendMode: "soft-light", opacity: 0.22 * strength }}>
      <canvas ref={ref} width={960} height={540} style={{ width: "100%", height: "100%" }} />
    </AbsoluteFill>
  );
};

export const Vignette: React.FC<{ strength: number }> = ({ strength }) =>
  strength <= 0 ? null : (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        background: `radial-gradient(ellipse 75% 70% at 50% 48%, transparent 55%, rgba(8,6,4,${0.55 * strength}) 100%)`,
      }}
    />
  );
