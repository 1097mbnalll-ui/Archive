import { AbsoluteFill, interpolate, OffthreadVideo, useCurrentFrame, useVideoConfig } from "remotion";

// A moving shot: a generated (illustrative) or licensed clip, graded to sit
// with the stills of the same film and given the same slow camera.
export const Clip: React.FC<{
  src: string;
  trimSeconds?: number;
  playbackRate?: number;
  zoom?: { from: number; to: number };
  grade?: { warmth: number; contrast: number; exposure: number; saturation?: number };
  durationInFrames: number;
}> = ({ src, trimSeconds = 0, playbackRate = 1, zoom, grade, durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = interpolate(frame, [0, Math.max(1, durationInFrames)], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const z = zoom ? zoom.from + (zoom.to - zoom.from) * (p * p * (3 - 2 * p)) : 1;
  const g = grade ?? { warmth: 0.6, contrast: 1.04, exposure: 1, saturation: 0.78 };
  // the same grade as the stills, in CSS terms: exposure, contrast, saturation,
  // and warmth as a faint umber wash in the shadows
  const filter = `brightness(${g.exposure}) contrast(${g.contrast}) saturate(${g.saturation ?? 0.8}) sepia(${(g.warmth * 0.18).toFixed(3)})`;
  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "#000" }}>
      <AbsoluteFill style={{ transform: `scale(${z})`, filter }}>
        <OffthreadVideo
          src={src}
          muted
          trimBefore={Math.round(trimSeconds * fps)}
          playbackRate={playbackRate}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
