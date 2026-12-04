import { AbsoluteFill, interpolate, Interactive, useCurrentFrame, useVideoConfig } from "remotion";
import { Words } from "./Words";

const SceneFade: React.FC<{ readonly children: React.ReactNode }> = ({ children }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        gap: 40,
        padding: "100px 160px",
        opacity: interpolate(frame, [durationInFrames - 0.6 * fps, durationInFrames], [1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        }),
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

const SceneInner = ({
  heading,
  body,
  caption,
}: {
  readonly heading: string;
  readonly body: string;
  readonly caption: string;
}) => {
  const { fps } = useVideoConfig();
  return (
    <SceneFade>
      {heading ? (
        <Words
          text={heading}
          delay={0.2 * fps}
          stagger={0.25 * fps}
          style={{ fontSize: 170, fontWeight: 700, color: "#f2c86b", lineHeight: 1.3, textShadow: "0 6px 30px rgba(0,0,0,0.45)" }}
        />
      ) : null}
      {body ? (
        <Words
          text={body}
          delay={(heading ? 1.2 : 0.3) * fps}
          stagger={0.18 * fps}
          style={{ fontSize: 76, color: "#fbf3e2", lineHeight: 1.7, textShadow: "0 4px 20px rgba(0,0,0,0.5)" }}
        />
      ) : null}
      {caption ? (
        <Words
          text={caption}
          delay={2.2 * fps}
          stagger={0.1 * fps}
          style={{ fontSize: 48, color: "#e0b97a" }}
        />
      ) : null}
    </SceneFade>
  );
};

export const Scene = Interactive.create({
  Component: SceneInner,
  layout: "absolute-fill",
  schema: {
    heading: { type: "string", default: "", description: "Heading" },
    body: { type: "string", default: "", description: "Body text" },
    caption: { type: "string", default: "", description: "Caption" },
  },
});
