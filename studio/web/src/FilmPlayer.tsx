import { Player, type PlayerRef } from "@remotion/player";
import { forwardRef } from "react";
import { Documentary } from "../../remotion/Documentary";
import type { ResolvedProject } from "./api";

// The very composition the exporter renders, played in the browser with sound.
export const FilmPlayer = forwardRef<PlayerRef, { slug: string; resolved: ResolvedProject; ambience: string | null; initialFrame?: number }>(
  ({ slug, resolved, ambience, initialFrame }, ref) => (
    <div className="player-wrap" dir="ltr">
      <Player
        ref={ref}
        component={Documentary}
        inputProps={{ slug, resolved, ambience }}
        durationInFrames={Math.max(1, resolved.durationInFrames)}
        fps={resolved.meta.fps}
        compositionWidth={resolved.meta.width}
        compositionHeight={resolved.meta.height}
        initialFrame={initialFrame}
        style={{ width: "100%", aspectRatio: `${resolved.meta.width} / ${resolved.meta.height}` }}
        controls
        clickToPlay
        doubleClickToFullscreen
        allowFullscreen
        showVolumeControls
        acknowledgeRemotionLicense
      />
    </div>
  ),
);

export const timecode = (frames: number, fps: number) => {
  const s = frames / fps;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
};
