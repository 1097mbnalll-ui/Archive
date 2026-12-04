import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

// Night sky over desert dunes, with a slow push-in across the whole video.
const rand = (n: number) => {
  const v = Math.sin(n * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};
const STARS = Array.from({ length: 90 }, (_, i) => ({
  x: rand(i + 1) * 100,
  y: rand(i + 101) * 60 + 1,
  r: 1 + rand(i + 201) * 2,
  phase: i * 0.7,
}));

export const Background = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  return (
    <AbsoluteFill
      style={{
        background: "linear-gradient(180deg, #0b1026 0%, #1c1f4a 45%, #5a3a3f 78%, #b9864f 100%)",
        scale: interpolate(frame, [0, durationInFrames], [1, 1.08], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: Easing.bezier(0.37, 0, 0.63, 1),
        }),
      }}
    >
      <svg width="100%" height="100%" viewBox="0 0 1920 1080" preserveAspectRatio="none">
        {STARS.map((s, i) => (
          <circle
            key={i}
            cx={(s.x / 100) * 1920}
            cy={(s.y / 100) * 1080}
            r={s.r}
            fill="#fff6dc"
            opacity={0.35 + 0.35 * Math.sin(frame / 18 + s.phase)}
          />
        ))}
        <mask id="crescent">
          <circle cx={1560} cy={210} r={70} fill="white" />
          <circle cx={1592} cy={188} r={62} fill="black" />
        </mask>
        <circle cx={1560} cy={210} r={70} fill="#f4e3b5" opacity={0.9} mask="url(#crescent)" />
        <path d="M0 860 C 320 760 560 800 860 860 S 1500 780 1920 840 L1920 1080 L0 1080 Z" fill="#7a5233" />
        <path d="M0 940 C 400 860 700 900 1050 950 S 1600 900 1920 930 L1920 1080 L0 1080 Z" fill="#4a3021" />
      </svg>
    </AbsoluteFill>
  );
};
