// Shared data model for a documentary project. Every stage (research, script,
// scenes, audio, render, studio UI) reads and writes these files, one per stage,
// inside projects/<slug>/.

export type Grade = "ثابت" | "حسن" | "ضعيف" | "مختلف فيه" | "غير متحقق";

export type ProjectMeta = {
  slug: string;
  title: string;
  /** Target running time in seconds (a guide for the writer; real length follows the narration). */
  targetSeconds: number;
  width: number;
  height: number;
  fps: number;
  identity: string;
  voice: {
    provider: "elevenlabs" | "upload";
    voiceId: string;
    modelId: string;
    stability: number;
    similarity: number;
    style: number;
    speed: number;
  };
  music: { enabled: boolean; file: string | null; volume: number };
  ambience: { enabled: boolean; volume: number };
  createdAt: string;
  updatedAt: string;
};

export type Paragraph = {
  id: string;
  /** Narration as spoken, fully vocalized where pronunciation matters. */
  text: string;
  /** Optional producer note (tone, emphasis). Not spoken. */
  direction?: string;
  /** Claim ids from research.json this paragraph relies on. */
  claimIds?: string[];
};

export type Script = { paragraphs: Paragraph[] };

export type CameraMove = {
  /** Start and end framing: zoom (1 = fit) and focal point in 0..1 image coords. */
  from: { zoom: number; x: number; y: number };
  to: { zoom: number; x: number; y: number };
  easing: "linear" | "ease" | "slow-in" | "slow-out";
};

export type TransitionKind = "cut" | "dissolve" | "ink" | "dust" | "dip";

/** Living layers laid over a plate or clip: wind-borne sand, drifting haze, heat shimmer, moving light. */
export type ShotFx = {
  sand?: number; // 0..1 density of wind-borne sand
  wind?: number; // px/s, positive blows towards the left
  haze?: number; // 0..1 drifting ground haze
  heat?: number; // 0..1 heat shimmer above the horizon
  horizon?: number; // 0..1 from the top, where the shimmer fades out
  light?: { from: number; to: number; strength: number }; // a soft band of light sweeping across (x 0..1)
  shake?: number; // px of hand-held tremor (a gust shaking the frame)
  focus?: { from: number; to: number; seconds?: number }; // blur in px at start and end (a focus pull), over `seconds` (default: the whole shot)
};

/**
 * A word set into the picture as motion graphics: grains of sand gather into
 * the calligraphy, or ink is laid down; it may scatter again on the wind.
 */
export type WordFx = {
  text: string;
  gloss?: string;
  atWord?: number;
  style: "sand" | "ink";
  /** light letters over a dark picture, or dark letters over a pale one */
  tone?: "light" | "dark";
  x: number; // centre, 0..1 of the frame
  y: number;
  size: number; // px at 1080p
  scatterAtWord?: number; // the sand blows away at this word (default: end of shot)
  scatter?: boolean; // false: the word stays until the cut
};

type ShotBase = {
  id: string;
  /** Starts at this word of the paragraph (0-based); first shot starts with the scene. */
  atWord?: number;
  /** Hard cut into this shot instead of the default short cross-fade. */
  cut?: boolean;
  fx?: ShotFx;
  words?: WordFx[];
  credit?: string;
};

export type Shot =
  | (ShotBase & {
      kind: "clip";
      /** A generated (illustrative) or licensed video clip. */
      src: string;
      trimSeconds?: number;
      playbackRate?: number;
      zoom?: { from: number; to: number };
      grade?: { warmth: number; contrast: number; exposure: number; saturation?: number };
    })
  | {
      id: string;
      kind: "plate";
      atWord?: number;
      cut?: boolean;
      fx?: ShotFx;
      words?: WordFx[];
      /** Pen strokes under lines of the pictured page, in image coordinates (0..1); `from` is the right end. */
      marks?: { from: [number, number]; to: [number, number]; atWord?: number; seconds?: number }[];
      image: string;
      depth?: string | null;
      camera: CameraMove;
      /** Strength of depth parallax (0 = flat Ken Burns). */
      parallax: number;
      dust: number;
      grade?: { warmth: number; contrast: number; exposure: number; saturation?: number };
      caption?: string;
      credit?: string;
    }
  | {
      id: string;
      kind: "manuscript";
      atWord?: number;
      lines: string[];
      /** Words to annotate; each appears with its gloss in the margin when spoken. */
      highlights: { word: string; gloss?: string; atWord?: number }[];
      source?: string;
      camera: CameraMove;
      paper: "parchment" | "paper";
      /** "present": an old page already written; "write": the ink is laid down as we watch. */
      reveal: "present" | "write";
      writeSeconds?: number;
    }
  | {
      id: string;
      kind: "map";
      atWord?: number;
      plate: string;
      plateSize: { width: number; height: number };
      bounds: { west: number; south: number; east: number; north: number };
      camera: { from: { lon: number; lat: number; zoom: number }; to: { lon: number; lat: number; zoom: number } };
      places: { name: string; lon: number; lat: number; atWord?: number; emphasis?: boolean }[];
      routes: { coords: [number, number][]; atWord?: number; style: "main" | "faint"; label?: string }[];
      caption?: string;
    }
  | {
      id: string;
      kind: "isnad";
      atWord?: number;
      chain: { name: string; note?: string; weak?: boolean; atWord?: number }[];
      heading: string;
      verdict?: string;
      verdictAtWord?: number;
    }
  | {
      id: string;
      kind: "title";
      atWord?: number;
      cut?: boolean;
      title: string;
      subtitle?: string;
      background?: string | null;
      depth?: string | null;
      camera?: CameraMove;
      /** "ink": the title is written in ink on the (paper) background. */
      style?: "light" | "ink";
      grade?: { warmth: number; contrast: number; exposure: number; saturation?: number };
      fx?: ShotFx;
    };

export type SfxCue = {
  file: string;
  /** Seconds from scene start, or anchored to a word (plus `offset` seconds). */
  at?: number;
  atWord?: number;
  offset?: number;
  volume: number;
  loop?: boolean;
  fadeSec?: number;
  fadeIn?: number;
  fadeOut?: number;
  /** Seconds to play; default: the whole file (or the rest of the scene when looping). */
  duration?: number;
  /** false: a hit that must not be pushed down under the narrator. */
  duck?: boolean;
  id?: string;
};

export type Scene = {
  id: string;
  title: string;
  paragraphId: string | null;
  /** Narrative/emotional intent, written by the director. */
  intent: string;
  shots: Shot[];
  transitionIn: { kind: TransitionKind; seconds: number };
  /** Silence before and after the narration within this scene. */
  padBefore: number;
  padAfter: number;
  /** Used when the scene has no narration. */
  minSeconds?: number;
  sfx: SfxCue[];
};

export type Scenes = { scenes: Scene[] };

export type WordTiming = { text: string; start: number; end: number };

export type VoiceTake = {
  paragraphId: string;
  file: string;
  /** Hash of text + voice settings, to know when the take is stale. */
  hash: string;
  duration: number;
  words: WordTiming[];
  /** "measured" from TTS alignment or forced alignment; "estimated" when no audio exists yet. */
  timing: "measured" | "estimated";
};

/** Everything the composition needs, resolved to concrete times. */
export type ResolvedScene = Scene & {
  startFrame: number;
  durationInFrames: number;
  /** Frame (relative to scene start) at which the narration begins. */
  voFrame: number;
  take: VoiceTake | null;
  /** Shot start frames relative to the scene. */
  shotStarts: number[];
};

export type ResolvedProject = {
  meta: ProjectMeta;
  scenes: ResolvedScene[];
  durationInFrames: number;
  /** Base URL for project files. Empty means use staticFile() (CLI render). */
  assetBase: string;
};
