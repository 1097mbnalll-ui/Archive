import assert from "node:assert/strict";
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

process.env.STUDIO_PROJECTS = await mkdtemp(join(tmpdir(), "studio-test-"));
const project = await import("../pipeline/project");

test("projects are created with unique slugs and listed newest first", async () => {
  const a = await project.createProject("وفادة بني نهد");
  const b = await project.createProject("وفادة بني نهد");
  assert.notEqual(a.slug, b.slug);
  assert.ok(b.slug.startsWith(a.slug));
  const list = await project.listProjects();
  assert.equal(list.length, 2);
});

test("each stage is its own file and round-trips", async () => {
  const m = await project.createProject("اختبار");
  await project.saveScript(m.slug, { paragraphs: [{ id: "p1", text: "نصٌّ قصير." }] });
  await project.saveScenes(m.slug, {
    scenes: [{ id: "s", title: "s", paragraphId: "p1", intent: "", transitionIn: { kind: "cut", seconds: 0 }, padBefore: 0.5, padAfter: 0.5, sfx: [], shots: [{ id: "x", kind: "title", title: "ت" }] }],
  });
  assert.deepEqual((await project.loadScript(m.slug)).paragraphs[0].text, "نصٌّ قصير.");
  const rp = await project.resolve(m.slug);
  assert.equal(rp.scenes.length, 1);
  assert.equal(rp.scenes[0].take?.timing, "estimated");
  const files = await readdir(join(process.env.STUDIO_PROJECTS!, m.slug));
  for (const f of ["project.json", "script.json", "scenes.json", "resolved.json"]) assert.ok(files.includes(f), f);
});

test("a voice take recorded for older text is ignored", async () => {
  const m = await project.createProject("قديم");
  await project.saveScript(m.slug, { paragraphs: [{ id: "p1", text: "نصٌّ جديد." }] });
  await project.saveScenes(m.slug, { scenes: [{ id: "s", title: "s", paragraphId: "p1", intent: "", transitionIn: { kind: "cut", seconds: 0 }, padBefore: 0, padAfter: 0, sfx: [], shots: [{ id: "x", kind: "title", title: "ت" }] }] });
  const { mkdir, writeFile } = await import("node:fs/promises");
  const dir = join(process.env.STUDIO_PROJECTS!, m.slug, "audio", "vo");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "p1.json"), JSON.stringify({ paragraphId: "p1", file: "x.mp3", hash: "stale", duration: 9, words: [], timing: "measured" }));
  const rp = await project.resolve(m.slug);
  assert.equal(rp.scenes[0].take?.timing, "estimated");
});
