import { AbsoluteFill, interpolate, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import type { ResolvedScene, Shot, WordFx } from "../shared/types";
import { useAsset } from "./assets";
import { Dust } from "./fx/Dust";
import { Living } from "./fx/Living";
import { Marks } from "./fx/Marks";
import { InkText, WordsLayer, type PlacedWord } from "./fx/Words";
import type { Identity } from "./identity";
import { Clip } from "./shots/Clip";
import { DepthPlate } from "./shots/DepthPlate";
import { Isnad } from "./shots/Isnad";
import { Manuscript } from "./shots/Manuscript";
import { MapJourney } from "./shots/MapJourney";
import { TitleText } from "./shots/Title";

const SHOT_FADE_SEC = 0.6;

const ShotView: React.FC<{ shot: Shot; scene: ResolvedScene; start: number; duration: number; identity: Identity }> = ({
  shot,
  scene,
  start,
  duration,
  identity,
}) => {
  const { fps } = useVideoConfig();
  const asset = useAsset();
  // narration word -> frame relative to this shot
  const at = (word?: number) => {
    if (word === undefined || !scene.take) return Math.round(0.4 * fps);
    const w = scene.take.words[Math.min(word, scene.take.words.length - 1)];
    return scene.voFrame + Math.round((w?.start ?? 0) * fps) - start;
  };

  const place = (words: WordFx[] | undefined): PlacedWord[] =>
    (words ?? []).map((w) => ({
      ...w,
      at: at(w.atWord),
      scatterAt: w.scatter === false ? duration + fps * 10 : w.scatterAtWord !== undefined ? at(w.scatterAtWord) : duration - Math.round(0.75 * fps),
    }));

  switch (shot.kind) {
    case "plate":
      return (
        <AbsoluteFill>
          <Living fx={shot.fx} durationInFrames={duration} seed={shot.id.length}>
            <DepthPlate
              src={asset(shot.image)}
              depth={shot.depth ? asset(shot.depth) : null}
              camera={shot.camera}
              parallax={shot.parallax}
              durationInFrames={duration}
              grade={shot.grade}
              heat={shot.fx?.heat ? { strength: shot.fx.heat, horizon: shot.fx.horizon ?? 0.4 } : undefined}
            />
          </Living>
          {shot.marks?.length ? (
            <Marks
              src={asset(shot.image)}
              marks={shot.marks.map((m) => ({ from: m.from, to: m.to, at: at(m.atWord), seconds: m.seconds ?? 1.2 }))}
              camera={shot.camera}
              durationInFrames={duration}
              color={identity.palette.annotation}
            />
          ) : null}
          <Dust amount={shot.dust} seed={shot.id.length} />
          <WordsLayer words={place(shot.words)} identity={identity} />
          {shot.credit ? <Credit text={shot.credit} identity={identity} /> : null}
        </AbsoluteFill>
      );
    case "clip":
      return (
        <AbsoluteFill>
          <Living fx={shot.fx} durationInFrames={duration} seed={shot.id.length}>
            <Clip src={asset(shot.src)} trimSeconds={shot.trimSeconds} playbackRate={shot.playbackRate} zoom={shot.zoom} grade={shot.grade} durationInFrames={duration} />
          </Living>
          <WordsLayer words={place(shot.words)} identity={identity} />
          {shot.credit ? <Credit text={shot.credit} identity={identity} /> : null}
        </AbsoluteFill>
      );
    case "manuscript":
      return (
        <Manuscript
          lines={shot.lines}
          highlights={shot.highlights.map((h) => ({ word: h.word, gloss: h.gloss, at: at(h.atWord) }))}
          source={shot.source}
          camera={shot.camera}
          paper={shot.paper}
          reveal={shot.reveal}
          writeFrames={Math.round((shot.writeSeconds ?? 6) * fps)}
          durationInFrames={duration}
          identity={identity}
        />
      );
    case "map":
      return (
        <MapJourney
          plate={shot.plate}
          plateSize={shot.plateSize}
          bounds={shot.bounds}
          camera={shot.camera}
          places={shot.places.map((p) => ({ ...p, at: at(p.atWord) }))}
          routes={shot.routes.map((r) => ({ ...r, at: at(r.atWord) }))}
          caption={shot.caption}
          durationInFrames={duration}
          identity={identity}
        />
      );
    case "isnad":
      return (
        <Isnad
          heading={shot.heading}
          chain={shot.chain.map((c, i) => {
            const appear = scene.voFrame - start + Math.round((0.3 + i * 0.55) * fps);
            return { ...c, at: appear, flagAt: c.atWord !== undefined ? Math.max(appear, at(c.atWord)) : appear + Math.round(0.6 * fps) };
          })}
          verdict={shot.verdict}
          verdictAt={shot.verdictAtWord !== undefined ? at(shot.verdictAtWord) : Math.max(0, duration - Math.round(4 * fps))}
          durationInFrames={duration}
          identity={identity}
        />
      );
    case "title":
      if (shot.style === "ink") {
        // the title is written in ink on the page we are already looking at
        return (
          <AbsoluteFill style={{ backgroundColor: identity.palette.paper }}>
            {shot.background && shot.camera ? (
              <Living fx={shot.fx} durationInFrames={duration} seed={shot.id.length}>
                <DepthPlate src={asset(shot.background)} depth={shot.depth ? asset(shot.depth) : null} camera={shot.camera} parallax={0.4} durationInFrames={duration} grade={shot.grade} />
              </Living>
            ) : null}
            <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", gap: 18 }}>
              <InkText text={shot.title} at={Math.round(0.3 * fps)} seconds={1.5} fadeAt={duration - Math.round(0.7 * fps)} size={150} family={identity.fonts.display} color={identity.palette.inkFresh} />
              {shot.subtitle ? (
                <InkText
                  text={shot.subtitle}
                  at={Math.round(1.7 * fps)}
                  seconds={1.0}
                  fadeAt={duration - Math.round(0.7 * fps)}
                  size={66}
                  weight={400}
                  family={identity.fonts.display}
                  color={identity.palette.annotation}
                />
              ) : null}
            </AbsoluteFill>
          </AbsoluteFill>
        );
      }
      return (
        <AbsoluteFill style={{ backgroundColor: identity.palette.night }}>
          {shot.background && shot.camera ? (
            <>
              <DepthPlate src={asset(shot.background)} depth={shot.depth ? asset(shot.depth) : null} camera={shot.camera} parallax={0.8} durationInFrames={duration} />
              <Dust amount={0.35} seed={7} />
            </>
          ) : null}
          <TitleText title={shot.title} subtitle={shot.subtitle} durationInFrames={duration} identity={identity} dark={false} />
        </AbsoluteFill>
      );
  }
};

const Credit: React.FC<{ text: string; identity: Identity }> = ({ text, identity }) => (
  <div
    dir="rtl"
    lang="ar"
    style={{
      position: "absolute",
      left: 48,
      bottom: 34,
      fontFamily: identity.fonts.text,
      fontSize: 22,
      color: identity.palette.text,
      opacity: 0.82,
      textShadow: "0 0 6px rgba(0,0,0,0.9), 0 1px 2px rgba(0,0,0,0.9)",
    }}
  >
    {text}
  </div>
);

const FadeIn: React.FC<{ frames: number; children: React.ReactNode }> = ({ frames, children }) => {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={{ opacity: frames > 0 ? interpolate(frame, [0, frames], [0, 1], { extrapolateRight: "clamp" }) : 1 }}>{children}</AbsoluteFill>;
};

export const SceneView: React.FC<{ scene: ResolvedScene; identity: Identity }> = ({ scene, identity }) => {
  const { fps } = useVideoConfig();
  const fade = Math.round(SHOT_FADE_SEC * fps);
  return (
    <AbsoluteFill style={{ backgroundColor: identity.palette.night }}>
      {scene.shots.map((shot, i) => {
        const start = scene.shotStarts[i];
        const end = i + 1 < scene.shots.length ? scene.shotStarts[i + 1] + fade : scene.durationInFrames;
        return (
          <Sequence key={shot.id} name={`${scene.title} · ${shot.kind}`} from={start} durationInFrames={Math.max(1, end - start)}>
            <FadeIn frames={i === 0 || ("cut" in shot && shot.cut) ? 0 : fade}>
              <ShotView shot={shot} scene={scene} start={start} duration={Math.max(1, end - start)} identity={identity} />
            </FadeIn>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
