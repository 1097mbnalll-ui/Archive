import type { ResolvedProject } from "./types";

// One description of the soundtrack, used both by the composition (preview)
// and by the final ffmpeg mix (export), so what you hear is what you get.
export type AudioCue = {
  role: "voice" | "sfx" | "hit" | "ambience" | "music"; // hit: an effect kept clear of the ducking
  src: string; // path under projects/
  fromFrame: number;
  durationInFrames: number | null; // null = play to the end of the file
  volume: number;
  loop: boolean;
  fadeInSec: number;
  fadeOutSec: number;
};

export const audioPlan = (rp: ResolvedProject, ambienceFile: string | null): AudioCue[] => {
  const { fps } = rp.meta;
  const cues: AudioCue[] = [];
  for (const s of rp.scenes) {
    if (s.take && s.take.file) {
      cues.push({ role: "voice", src: s.take.file, fromFrame: s.startFrame + s.voFrame, durationInFrames: null, volume: 1, loop: false, fadeInSec: 0, fadeOutSec: 0 });
    }
    for (const c of s.sfx) {
      const local =
        c.atWord !== undefined && s.take
          ? s.voFrame + Math.round(((s.take.words[Math.min(c.atWord, s.take.words.length - 1)]?.start ?? 0) + (c.offset ?? 0)) * fps)
          : Math.round(((c.at ?? 0) + (c.offset ?? 0)) * fps);
      const from = Math.max(0, s.startFrame + local);
      const duration = c.duration !== undefined ? Math.round(c.duration * fps) : c.loop ? s.durationInFrames - local : null;
      cues.push({
        role: c.duck === false ? "hit" : "sfx",
        src: c.file,
        fromFrame: from,
        durationInFrames: duration,
        volume: c.volume,
        loop: Boolean(c.loop),
        fadeInSec: c.fadeIn ?? c.fadeSec ?? 0,
        fadeOutSec: c.fadeOut ?? c.fadeSec ?? 0,
      });
    }
  }
  if (ambienceFile && rp.meta.ambience.enabled) {
    cues.push({ role: "ambience", src: ambienceFile, fromFrame: 0, durationInFrames: rp.durationInFrames, volume: rp.meta.ambience.volume, loop: true, fadeInSec: 2, fadeOutSec: 3 });
  }
  if (rp.meta.music.enabled && rp.meta.music.file) {
    cues.push({ role: "music", src: rp.meta.music.file, fromFrame: 0, durationInFrames: rp.durationInFrames, volume: rp.meta.music.volume, loop: true, fadeInSec: 3, fadeOutSec: 4 });
  }
  return cues;
};
