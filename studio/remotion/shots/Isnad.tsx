import { AbsoluteFill, Easing, Img, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { useAsset } from "../assets";
import type { Identity } from "../identity";

// The chain of transmission, written link by link as the narrator names each
// narrator. A weak link is not hidden: the ink line breaks there, and the
// critics' verdict is written beside it in the annotator's red.

export const Isnad: React.FC<{
  heading: string;
  chain: { name: string; note?: string; weak?: boolean; at: number; flagAt: number }[];
  verdict?: string;
  verdictAt: number;
  durationInFrames: number;
  identity: Identity;
}> = ({ heading, chain, verdict, verdictAt, durationInFrames, identity }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const cx = width / 2;
  const asset = useAsset();
  const { palette, fonts } = identity;

  const top = 230;
  const bottom = height - (verdict ? 230 : 140);
  const step = chain.length > 1 ? (bottom - top) / (chain.length - 1) : 0;
  const nameSize = Math.min(60, step * 0.5);
  const gap = nameSize * 0.62;
  const push = interpolate(frame, [0, durationInFrames], [1.0, 1.06], { extrapolateRight: "clamp" });
  const ease = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const, easing: Easing.inOut(Easing.quad) };

  return (
    <AbsoluteFill style={{ backgroundColor: palette.night, overflow: "hidden" }}>
      <AbsoluteFill style={{ scale: String(push) }}>
        <Img src={asset("_shared/textures/paper.jpg")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        <div
          dir="rtl"
          lang="ar"
          style={{
            position: "absolute",
            top: 80,
            width: "100%",
            textAlign: "center",
            fontFamily: fonts.display,
            fontWeight: 700,
            fontSize: 64,
            color: palette.clay,
            opacity: interpolate(frame, [0, 0.8 * fps], [0, 1], ease),
          }}
        >
          {heading}
        </div>
        <svg width="100%" height="100%" style={{ position: "absolute", inset: 0 }}>
          {chain.slice(1).map((n, i) => {
            const y1 = top + i * step + gap;
            const y2 = top + (i + 1) * step - gap;
            const q = interpolate(frame, [n.at - 0.45 * fps, n.at], [0, 1], ease);
            const weak = (n.weak && frame >= n.flagAt) || (chain[i].weak && frame >= chain[i].flagAt);
            const mid = (y1 + y2) / 2;
            return weak ? (
              <g key={i} stroke={palette.annotation} strokeWidth={4} strokeLinecap="round">
                <line x1={cx} y1={y1} x2={cx} y2={y1 + (mid - 14 - y1) * Math.min(1, q * 2)} />
                {q > 0.5 ? <line x1={cx} y1={mid + 14} x2={cx} y2={mid + 14 + (y2 - mid - 14) * (q - 0.5) * 2} /> : null}
                {q > 0.45 ? (
                  <path d={`M${cx - 12},${mid - 8} L${cx + 12},${mid + 8} M${cx + 12},${mid - 8} L${cx - 12},${mid + 8}`} strokeWidth={3} opacity={Math.min(1, (q - 0.45) * 4)} />
                ) : null}
              </g>
            ) : (
              <line key={i} x1={cx} y1={y1} x2={cx} y2={y1 + (y2 - y1) * q} stroke={palette.ink} strokeWidth={3.5} strokeLinecap="round" />
            );
          })}
        </svg>
        {chain.map((n, i) => {
          const q = interpolate(frame, [n.at, n.at + 0.7 * fps], [0, 1], ease);
          const noteQ = interpolate(frame, [n.flagAt, n.flagAt + 1.2 * fps], [0, 1], ease);
          const flagged = Boolean(n.weak) && frame >= n.flagAt;
          const y = top + i * step;
          return (
            <div key={i}>
              <div
                dir="rtl"
                lang="ar"
                style={{
                  position: "absolute",
                  top: y - nameSize * 0.78,
                  left: 0,
                  width: "100%",
                  textAlign: "center",
                  fontFamily: fonts.manuscript,
                  fontWeight: 700,
                  fontSize: nameSize,
                  lineHeight: 1.5,
                  color: flagged ? palette.annotation : palette.ink,
                  clipPath: `inset(-30% 0 -30% ${(1 - q) * 100}%)`,
                }}
              >
                {n.name}
              </div>
              {n.note ? (
                <div
                  dir="rtl"
                  lang="ar"
                  style={{
                    position: "absolute",
                    top: y - 24,
                    left: 150,
                    width: 560,
                    textAlign: "right",
                    fontFamily: fonts.text,
                    fontSize: 30,
                    lineHeight: 1.45,
                    color: n.weak ? palette.annotation : palette.clay,
                    borderRight: `2px solid ${n.weak ? palette.annotation : palette.clay}`,
                    paddingRight: 18,
                    clipPath: `inset(-30% 0 -30% ${(1 - noteQ) * 100}%)`,
                  }}
                >
                  {n.note}
                </div>
              ) : null}
            </div>
          );
        })}
        {verdict ? (
          <div
            dir="rtl"
            lang="ar"
            style={{
              position: "absolute",
              bottom: 95,
              width: "100%",
              textAlign: "center",
              fontFamily: fonts.text,
              fontWeight: 600,
              fontSize: 44,
              color: palette.annotation,
              opacity: interpolate(frame, [verdictAt, verdictAt + fps], [0, 1], ease),
            }}
          >
            {verdict}
          </div>
        ) : null}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
