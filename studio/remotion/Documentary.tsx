import { Audio } from "@remotion/media";
import { AbsoluteFill, interpolate, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { audioPlan } from "../shared/audioPlan";
import type { ResolvedProject, ResolvedScene } from "../shared/types";
import { AssetBase, useAsset } from "./assets";
import { Grain, Vignette } from "./fx/Grain";
import { maskDataUrl } from "./fx/mask";
import { getIdentity, type Identity } from "./identity";
import { SceneView } from "./SceneView";
import "./fonts";

export type DocumentaryProps = {
  slug: string;
  resolved: ResolvedProject | null;
  ambience: string | null;
};

const Transition: React.FC<{ scene: ResolvedScene; identity: Identity; first: boolean; children: React.ReactNode }> = ({
  scene,
  identity,
  first,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { kind } = scene.transitionIn;
  const frames = Math.max(1, Math.round(scene.transitionIn.seconds * fps));
  const p = interpolate(frame, [0, frames], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  if (first || kind === "cut" || p >= 1) return <AbsoluteFill>{children}</AbsoluteFill>;
  if (kind === "dissolve") return <AbsoluteFill style={{ opacity: p }}>{children}</AbsoluteFill>;
  if (kind === "dip") {
    // darkness rises over the outgoing scene, then lifts off the incoming one
    const dark = p < 0.5 ? p * 2 : (1 - p) * 2;
    return (
      <AbsoluteFill>
        <AbsoluteFill style={{ opacity: p < 0.5 ? 0 : 1 }}>{children}</AbsoluteFill>
        <AbsoluteFill style={{ backgroundColor: identity.palette.night, opacity: dark }} />
      </AbsoluteFill>
    );
  }
  const url = maskDataUrl(kind, p, scene.id.length);
  return (
    <AbsoluteFill
      style={{
        maskImage: `url(${url})`,
        WebkitMaskImage: `url(${url})`,
        maskSize: "100% 100%",
        WebkitMaskSize: "100% 100%",
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

const Soundtrack: React.FC<{ rp: ResolvedProject; ambience: string | null }> = ({ rp, ambience }) => {
  const asset = useAsset();
  const { fps } = rp.meta;
  return (
    <>
      {audioPlan(rp, ambience).map((c, i) => {
        const len = c.durationInFrames;
        return (
          <Sequence key={i} from={c.fromFrame} durationInFrames={len ?? undefined} layout="none" name={`${c.role}: ${c.src}`}>
            <Audio
              src={asset(c.src)}
              loop={c.loop}
              volume={(f) => {
                let v = c.volume;
                if (c.fadeInSec > 0) v *= Math.min(1, f / (c.fadeInSec * fps));
                if (c.fadeOutSec > 0 && len) v *= Math.min(1, Math.max(0, (len - f) / (c.fadeOutSec * fps)));
                return v;
              }}
            />
          </Sequence>
        );
      })}
    </>
  );
};

export const Documentary: React.FC<DocumentaryProps> = ({ resolved, ambience }) => {
  if (!resolved) return <AbsoluteFill style={{ backgroundColor: "#111" }} />;
  const identity = getIdentity(resolved.meta.identity);
  return (
    <AssetBase.Provider value={resolved.assetBase}>
      <AbsoluteFill style={{ backgroundColor: identity.palette.night }}>
        {resolved.scenes.map((scene, i) => (
          <Sequence key={scene.id} name={scene.title} from={scene.startFrame} durationInFrames={scene.durationInFrames}>
            <Transition scene={scene} identity={identity} first={i === 0}>
              <SceneView scene={scene} identity={identity} />
            </Transition>
          </Sequence>
        ))}
        <Vignette strength={identity.vignette} />
        <Grain strength={identity.grain} />
        <Soundtrack rp={resolved} ambience={ambience} />
      </AbsoluteFill>
    </AssetBase.Provider>
  );
};
