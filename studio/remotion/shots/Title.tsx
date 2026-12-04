import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { Identity } from "../identity";

// Type set over the image like a film title: it settles out of a soft focus
// rather than flying in, and a hairline rule opens beneath it.
export const TitleText: React.FC<{ title: string; subtitle?: string; durationInFrames: number; identity: Identity; dark: boolean }> = ({
  title,
  subtitle,
  durationInFrames,
  identity,
  dark,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { palette, fonts } = identity;
  const ease = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const, easing: Easing.bezier(0.2, 0, 0, 1) };
  const inT = interpolate(frame, [0.4 * fps, 2.4 * fps], [0, 1], ease);
  const rule = interpolate(frame, [1.4 * fps, 3.2 * fps], [0, 1], ease);
  const sub = interpolate(frame, [2.2 * fps, 3.6 * fps], [0, 1], ease);
  // fade out and hold a beat of black before the cut
  const out = interpolate(frame, [durationInFrames - 2.4 * fps, durationInFrames - 0.6 * fps], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const color = dark ? palette.ink : palette.text;
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: out }}>
      <div dir="rtl" lang="ar" style={{ textAlign: "center" }}>
        <div
          style={{
            fontFamily: fonts.display,
            fontWeight: 700,
            fontSize: 150,
            lineHeight: 1.25,
            color,
            opacity: inT,
            filter: `blur(${(1 - inT) * 14}px)`,
            scale: String(1.04 - 0.04 * inT),
            textShadow: dark ? undefined : "0 2px 18px rgba(10,8,6,0.55)",
          }}
        >
          {title}
        </div>
        <div style={{ height: 2, margin: "26px auto 30px", width: `${rule * 520}px`, backgroundColor: dark ? palette.annotation : palette.sand, opacity: 0.85 }} />
        {subtitle ? (
          <div
            style={{
              fontFamily: fonts.text,
              fontSize: 50,
              color,
              opacity: sub * 0.92,
              textShadow: dark ? undefined : "0 2px 12px rgba(10,8,6,0.6)",
            }}
          >
            {subtitle}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
