import assert from "node:assert/strict";
import { test } from "node:test";
import { wordsFromAlignment } from "../pipeline/voice";

const align = (text: string, step = 0.1) => {
  const characters = [...text];
  return {
    characters,
    character_start_times_seconds: characters.map((_, i) => i * step),
    character_end_times_seconds: characters.map((_, i) => (i + 1) * step),
  };
};

test("character alignment folds into the script's words", () => {
  const text = "وَفْدُ نَهْدٍ، قَدِمَ.";
  const words = wordsFromAlignment(text, align(text));
  assert.deepEqual(words.map((w) => w.text), ["وَفْدُ", "نَهْدٍ،", "قَدِمَ."]);
  assert.equal(words[0].start, 0);
  const second = [..."وَفْدُ "].length;
  assert.ok(Math.abs(words[1].start - second * 0.1) < 1e-9);
  assert.ok(words.every((w, i) => i === 0 || w.start >= words[i - 1].end));
});

test("when the service splits words differently, timings are spread proportionally", () => {
  const text = "كلمة أخرى ثالثة";
  // service returns the audio as one run without spaces
  const words = wordsFromAlignment(text, align("كلمةأخرىثالثة"));
  assert.equal(words.length, 3);
  assert.deepEqual(words.map((w) => w.text), ["كلمة", "أخرى", "ثالثة"]);
  assert.ok(words[2].end <= 1.3 + 1e-9);
  assert.ok(words[0].start < words[1].start && words[1].start < words[2].start);
});
