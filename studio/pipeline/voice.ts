import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { splitWords } from "../shared/timeline";
import type { Paragraph, ProjectMeta, VoiceTake, WordTiming } from "../shared/types";
import { projectDir, PROJECTS } from "./paths";
import { probeDuration } from "./ffmpeg";

// Narration leads; picture follows. Each paragraph is voiced on its own (with
// its neighbours as context so the intonation flows), and the character-level
// alignment ElevenLabs returns is folded into word timings that drive the cut.

const API = "https://api.elevenlabs.io/v1";
// In the cloud environment the key is injected by the network proxy; locally set ELEVENLABS_API_KEY.
const key = () => process.env.ELEVENLABS_API_KEY ?? "proxy-injected";

export const takeHash = (text: string, meta: ProjectMeta) =>
  createHash("sha1").update(JSON.stringify([text, meta.voice])).digest("hex").slice(0, 16);

type Alignment = { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] };

/** Fold character alignment into the timeline's words (same whitespace split). */
export const wordsFromAlignment = (text: string, a: Alignment): WordTiming[] => {
  const target = splitWords(text);
  const words: WordTiming[] = [];
  let cur = "";
  let start = 0;
  let end = 0;
  a.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) {
      if (cur) words.push({ text: cur, start, end });
      cur = "";
      return;
    }
    if (!cur) start = a.character_start_times_seconds[i];
    cur += ch;
    end = a.character_end_times_seconds[i];
  });
  if (cur) words.push({ text: cur, start, end });
  if (words.length === target.length) return words.map((w, i) => ({ ...w, text: target[i] }));
  // the service normalised the text differently: map proportionally by character offset
  const total = target.join("").length;
  const dur = words.length ? words[words.length - 1].end : 0;
  let acc = 0;
  return target.map((w) => {
    const s = (acc / total) * dur;
    acc += w.length;
    return { text: w, start: s, end: (acc / total) * dur };
  });
};

export const listVoices = async () => {
  const res = await fetch(`${API}/voices`, { headers: { "xi-api-key": key() } });
  if (!res.ok) throw new Error(`ElevenLabs voices: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { voices: { voice_id: string; name: string; labels?: Record<string, string>; preview_url?: string }[] };
  return data.voices.map((v) => ({ id: v.voice_id, name: v.name, labels: v.labels ?? {}, preview: v.preview_url ?? null }));
};

export const voiceParagraph = async (slug: string, meta: ProjectMeta, p: Paragraph, prev?: Paragraph, next?: Paragraph): Promise<VoiceTake> => {
  if (!meta.voice.voiceId) throw new Error("No narrator voice selected (project.voice.voiceId).");
  const res = await fetch(`${API}/text-to-speech/${meta.voice.voiceId}/with-timestamps?output_format=mp3_44100_192`, {
    method: "POST",
    headers: { "xi-api-key": key(), "Content-Type": "application/json" },
    body: JSON.stringify({
      text: p.text,
      model_id: meta.voice.modelId,
      language_code: "ar",
      previous_text: prev?.text,
      next_text: next?.text,
      voice_settings: {
        stability: meta.voice.stability,
        similarity_boost: meta.voice.similarity,
        style: meta.voice.style,
        use_speaker_boost: true,
        speed: meta.voice.speed,
      },
    }),
  });
  if (!res.ok) throw new Error(`ElevenLabs TTS ${p.id}: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { audio_base64: string; alignment: Alignment };
  return saveTake(slug, meta, p, Buffer.from(data.audio_base64, "base64"), data.alignment);
};

const saveTake = async (slug: string, meta: ProjectMeta, p: Paragraph, audio: Buffer, a: Alignment): Promise<VoiceTake> => {
  const dir = join(projectDir(slug), "audio", "vo");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${p.id}.mp3`), audio);
  const file = `${slug}/audio/vo/${p.id}.mp3`;
  const words = wordsFromAlignment(p.text, a);
  const duration = await probeDuration(join(PROJECTS, file));
  const take: VoiceTake = { paragraphId: p.id, file, hash: takeHash(p.text, meta), duration, words, timing: "measured" };
  await writeFile(join(dir, `${p.id}.json`), JSON.stringify(take, null, 2));
  return take;
};

/**
 * A narration you recorded yourself: ElevenLabs forced alignment finds when
 * each word of the paragraph is spoken in your file.
 */
export const alignRecording = async (slug: string, meta: ProjectMeta, p: Paragraph, audio: Buffer, filename: string): Promise<VoiceTake> => {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio)]), filename);
  form.append("text", p.text);
  const res = await fetch(`${API}/forced-alignment`, { method: "POST", headers: { "xi-api-key": key() }, body: form });
  if (!res.ok) throw new Error(`ElevenLabs alignment ${p.id}: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { characters: { text: string; start: number; end: number }[] };
  const a: Alignment = {
    characters: data.characters.map((c) => c.text),
    character_start_times_seconds: data.characters.map((c) => c.start),
    character_end_times_seconds: data.characters.map((c) => c.end),
  };
  return saveTake(slug, { ...meta }, p, audio, a);
};
