import type React from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { ARABIC_FONT } from "./fonts";

// Reveals Arabic text word by word (never letter by letter, so letters stay joined).
export const Words: React.FC<{
  readonly text: string;
  readonly delay: number;
  readonly stagger: number;
  readonly style: React.CSSProperties;
}> = ({ text, delay, stagger, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = text.split(" ");

  return (
    <div dir="rtl" lang="ar" style={{ fontFamily: ARABIC_FONT, textAlign: "center", ...style }}>
      {words.map((word, i) => {
        const start = delay + i * stagger;
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              marginInline: "0.14em",
              opacity: interpolate(frame, [start, start + 0.6 * fps], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              }),
              translate: interpolate(frame, [start, start + 0.8 * fps], ["0px 40px", "0px 0px"], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
                easing: Easing.bezier(0.16, 1, 0.3, 1),
              }),
            }}
          >
            {word}
          </span>
        );
      })}
    </div>
  );
};
