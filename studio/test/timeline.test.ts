import assert from "node:assert/strict";
import { test } from "node:test";
import { BREATH, estimateTake, resolveProject, splitWords, wordFrame } from "../shared/timeline";
import type { ProjectMeta, Scene, Scenes, Script, VoiceTake } from "../shared/types";

const meta = {
  slug: "t", title: "t", targetSeconds: 60, width: 1920, height: 1080, fps: 30, identity: "nahd",
  voice: { provider: "elevenlabs", voiceId: "", modelId: "m", stability: 0.5, similarity: 0.8, style: 0, speed: 1 },
  music: { enabled: false, file: null, volume: 0.2 }, ambience: { enabled: false, volume: 0.3 },
  createdAt: "", updatedAt: "",
} as ProjectMeta;

const script: Script = { paragraphs: [{ id: "a", text: "قال الراوي: كلمة ثانية." }, { id: "b", text: "ثم انتهى الخبر." }] };

const scene = (id: string, paragraphId: string | null, kind: Scene["transitionIn"]["kind"], seconds: number, extra: Partial<Scene> = {}): Scene => ({
  id, title: id, paragraphId, intent: "", transitionIn: { kind, seconds }, padBefore: 0.5, padAfter: 0.5, sfx: [],
  shots: [{ id: `${id}-1`, kind: "title", title: id }, { id: `${id}-2`, kind: "title", title: "x", atWord: 2 }],
  ...extra,
} as Scene);

const take = (pid: string, words: [number, number][]): VoiceTake => ({
  paragraphId: pid, file: `t/audio/vo/${pid}.mp3`, hash: "h", timing: "measured",
  duration: words[words.length - 1][1],
  words: words.map(([start, end], i) => ({ text: `w${i}`, start, end })),
});

test("splitWords keeps punctuation attached and drops empty tokens", () => {
  assert.deepEqual(splitWords("  قال  الراوي:\nكلمة "), ["قال", "الراوي:", "كلمة"]);
});

test("estimated take is monotonic, flagged, and rests longer at full stops", () => {
  const t = estimateTake(script.paragraphs[0]);
  assert.equal(t.timing, "estimated");
  assert.equal(t.words.length, 4);
  for (let i = 1; i < t.words.length; i++) assert.ok(t.words[i].start >= t.words[i - 1].end);
  const gapAfterColon = t.words[2].start - t.words[1].end;
  const plainGap = t.words[3].start - t.words[2].end;
  assert.ok(gapAfterColon > plainGap);
});

test("scene length follows the narration, and shots start on their word", () => {
  const scenes: Scenes = { scenes: [scene("s1", "a", "cut", 0)] };
  const rp = resolveProject(meta, script, scenes, { a: take("a", [[0, 0.4], [0.5, 1], [1.2, 1.6], [1.7, 2.5]]) });
  const s = rp.scenes[0];
  assert.equal(s.durationInFrames, Math.round((0.5 + 2.5 + 0.5) * 30));
  assert.equal(s.voFrame, 15);
  assert.deepEqual(s.shotStarts, [0, 15 + 36]); // word 2 starts at 1.2 s
  assert.equal(wordFrame(s, 3, 30), 15 + 51);
});

test("a transition overlaps scenes but never the two narrations", () => {
  const scenes: Scenes = { scenes: [scene("s1", "a", "cut", 0), scene("s2", "b", "dissolve", 2)] };
  const rp = resolveProject(meta, script, scenes, {
    a: take("a", [[0, 0.5], [0.6, 1], [1.1, 1.5], [1.6, 2]]),
    b: take("b", [[0, 0.5], [0.6, 1], [1.1, 1.5]]),
  });
  const [s1, s2] = rp.scenes;
  assert.equal(s2.startFrame, s1.startFrame + s1.durationInFrames - 60);
  const firstVoiceEnds = (s1.startFrame + s1.voFrame) / 30 + 2;
  const secondVoiceStarts = (s2.startFrame + s2.voFrame) / 30;
  assert.ok(secondVoiceStarts - firstVoiceEnds >= BREATH - 1 / 30, `gap ${secondVoiceStarts - firstVoiceEnds}`);
  assert.equal(rp.durationInFrames, s2.startFrame + s2.durationInFrames);
});

test("a silent scene uses its minimum length", () => {
  const scenes: Scenes = { scenes: [scene("t", null, "cut", 0, { minSeconds: 7.5 })] };
  const rp = resolveProject(meta, script, scenes, {});
  assert.equal(rp.scenes[0].durationInFrames, 225);
  assert.equal(rp.scenes[0].take, null);
});
