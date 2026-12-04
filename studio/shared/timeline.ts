import type {
  Paragraph,
  ProjectMeta,
  ResolvedProject,
  ResolvedScene,
  Scenes,
  Script,
  VoiceTake,
  WordTiming,
} from "./types";

/** Narration words as the timeline counts them (split on whitespace). */
export const splitWords = (text: string): string[] =>
  text.split(/\s+/).filter((w) => w.length > 0);

/**
 * Placeholder timing used only until real narration exists: a measured
 * documentary pace with longer rests at punctuation. Flagged "estimated".
 */
export const estimateTake = (p: Paragraph, pace = 1): VoiceTake => {
  const words: WordTiming[] = [];
  let t = 0;
  for (const w of splitWords(p.text)) {
    // ~0.42 s for a five-letter word: a measured documentary delivery
    const letters = w.replace(/[\u064B-\u065F\u0670\u00AB\u00BB\u060C\u061B.:!\u061F]/g, "").length;
    const len = (0.14 + letters * 0.056) / pace;
    words.push({ text: w, start: t, end: t + len });
    t += len;
    if (/[.؟!:…]$/.test(w)) t += 0.55;
    else if (/[،,؛]$/.test(w)) t += 0.3;
    else t += 0.06;
  }
  return {
    paragraphId: p.id,
    file: "",
    hash: "estimated",
    duration: t,
    words,
    timing: "estimated",
  };
};

/** Minimum silence between one scene's narration and the next (seconds). */
export const BREATH = 0.5;

export const resolveProject = (
  meta: ProjectMeta,
  script: Script,
  scenes: Scenes,
  takes: Record<string, VoiceTake | undefined>,
  assetBase = "",
): ResolvedProject => {
  const { fps } = meta;
  const paragraphs = new Map(script.paragraphs.map((p) => [p.id, p]));
  const resolved: ResolvedScene[] = [];
  let cursor = 0;

  const overlapSeconds = (i: number) => {
    const s = scenes.scenes[i];
    return !s || i === 0 || s.transitionIn.kind === "cut" ? 0 : s.transitionIn.seconds;
  };

  scenes.scenes.forEach((scene, i) => {
    const paragraph = scene.paragraphId ? paragraphs.get(scene.paragraphId) : undefined;
    const take = paragraph ? (takes[paragraph.id] ?? estimateTake(paragraph)) : null;
    const voSeconds = take ? take.duration : 0;
    // The next scene's transition must not swallow this scene's last words, nor
    // bring the next narrator line in before a breath: keep >= BREATH between them.
    const next = scenes.scenes[i + 1];
    const tail = take && next ? Math.max(scene.padAfter, overlapSeconds(i + 1) - next.padBefore + BREATH) : scene.padAfter;
    const seconds = Math.max(
      scene.padBefore + voSeconds + tail,
      scene.minSeconds ?? 0,
      1,
    );
    const durationInFrames = Math.round(seconds * fps);
    const overlap = Math.round(overlapSeconds(i) * fps);
    const startFrame = Math.max(0, cursor - overlap);
    const voFrame = Math.round(scene.padBefore * fps);

    const shotStarts = scene.shots.map((shot, si) => {
      if (si === 0 || shot.atWord === undefined || !take) return si === 0 ? 0 : voFrame;
      const w = take.words[Math.min(shot.atWord, take.words.length - 1)];
      return voFrame + Math.round((w?.start ?? 0) * fps);
    });

    resolved.push({ ...scene, startFrame, durationInFrames, voFrame, take, shotStarts });
    cursor = startFrame + durationInFrames;
  });

  return { meta, scenes: resolved, durationInFrames: Math.max(cursor, 1), assetBase };
};

/** Frame (relative to scene start) at which word `index` of the scene's narration begins. */
export const wordFrame = (scene: ResolvedScene, index: number | undefined, fps: number): number => {
  if (index === undefined || !scene.take) return 0;
  const w = scene.take.words[Math.min(index, scene.take.words.length - 1)];
  return scene.voFrame + Math.round((w?.start ?? 0) * fps);
};
