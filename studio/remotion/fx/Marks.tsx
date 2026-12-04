import { useEffect, useState } from "react";
import { AbsoluteFill, cancelRender, continueRender, delayRender, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { CameraMove } from "../../shared/types";
import { cameraAt, progressOf } from "../camera";

// A reader's pen stroke under a line of a real page: drawn right to left as
// the narrator reaches it, following the same camera as the page beneath.
export type PlacedMark = { from: [number, number]; to: [number, number]; at: number; seconds: number };

export const Marks: React.FC<{ src: string; marks: PlacedMark[]; camera: CameraMove; durationInFrames: number; color: string }> = ({
  src,
  marks,
  camera,
  durationInFrames,
  color,
}) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const [aspect, setAspect] = useState<number | null>(null);
  const [handle] = useState(() => delayRender(`marks ${src}`));
  useEffect(() => {
    const im = new Image();
    im.onload = () => {
      setAspect(im.naturalWidth / im.naturalHeight);
      continueRender(handle);
    };
    im.onerror = () => cancelRender(new Error(`Could not load ${src}`));
    im.src = src;
  }, [src, handle]);
  if (!aspect) return null;
  const cam = cameraAt(camera, progressOf(frame, durationInFrames, camera.easing));
  const va = width / height;
  const sc = (va > aspect ? [1, aspect / va] : [va / aspect, 1]).map((v) => v / cam.zoom);
  const toScreen = ([x, y]: [number, number]) => [((x - cam.x) / sc[0] + 0.5) * width, ((y - cam.y) / sc[1] + 0.5) * height];
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <svg width={width} height={height}>
        {marks.map((m, i) => {
          const p = interpolate(frame, [m.at, m.at + m.seconds * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.5, 0, 0.3, 1) });
          if (p <= 0) return null;
          // `from` is the right end: Arabic is underlined the way it is read
          const [x1, y1] = toScreen(m.from);
          const [x2, y2] = toScreen(m.to);
          const len = Math.hypot(x2 - x1, y2 - y1);
          const sag = len * 0.012;
          const d = `M ${x1} ${y1} Q ${(x1 + x2) / 2} ${(y1 + y2) / 2 + sag} ${x2} ${y2 - sag * 0.4}`;
          const w = Math.max(2.5, 5.5 * (cam.zoom / 1.6));
          return (
            <path key={i} d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeOpacity={0.85} strokeDasharray={len * 1.05} strokeDashoffset={len * 1.05 * (1 - p)} />
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};
