import { join } from "node:path";
import { depthForProject } from "./depth";
import { importCommons, searchCommons } from "./images";
import { PROJECTS } from "./paths";
import { loadMeta, loadScript, resolve } from "./project";
import { renderFilm, renderFrame } from "./render";
import { generateSfx, soundDesign, synthWindBed } from "./sfx";
import { makeReliefPlate } from "./terrain";
import { makePaper } from "./textures";
import { listVoices, voiceParagraph } from "./voice";

// npm run pipe -- <command> <slug> [...]
const [cmd, slug, ...rest] = process.argv.slice(2);
const usage = `commands:
  textures                      generate paper textures
  relief <name> <w> <s> <e> <n> [width] [zoom]   terrain plate
  resolve <slug>                write resolved.json (timeline)
  voices                        list ElevenLabs voices
  voice <slug> [paragraphId]    narrate (all paragraphs, or one)
  wind <slug> [seconds]         synthesise the wind bed
  sfx <slug> <name> <seconds> <prompt...>   ElevenLabs sound effect
  sound-design <slug> [--generate] [--yes]   place (and generate) the effects in sound-design.json
  search <query...>             search Wikimedia Commons
  import <slug> <id> <query...> import first Commons match as asset <id>
  depth <slug> [ids...]         depth maps for image assets
  frame <slug> <frame> [out]    render one frame (PNG, half size)
  render <slug> [1080p|2160p] [--scene id]   export MP4`;

const main = async () => {
  switch (cmd) {
    case "textures":
      for (const k of ["parchment", "paper"] as const) console.log(await makePaper(k));
      break;
    case "relief": {
      const [w, s, e, n, width, zoom] = rest.map(Number);
      console.log(await makeReliefPlate(slug, { west: w, south: s, east: e, north: n }, width || 3600, zoom || 8));
      break;
    }
    case "resolve": {
      const rp = await resolve(slug);
      console.log(`${rp.scenes.length} scenes, ${(rp.durationInFrames / rp.meta.fps).toFixed(1)} s`);
      for (const s of rp.scenes) console.log(`  ${s.id.padEnd(14)} ${(s.startFrame / rp.meta.fps).toFixed(1).padStart(6)}s  ${(s.durationInFrames / rp.meta.fps).toFixed(1).padStart(5)}s  ${s.take?.timing ?? "-"}`);
      break;
    }
    case "voices":
      for (const v of await listVoices()) console.log(v.id, v.name, JSON.stringify(v.labels));
      break;
    case "voice": {
      const meta = (await loadMeta(slug))!;
      const { paragraphs } = await loadScript(slug);
      for (let i = 0; i < paragraphs.length; i++) {
        if (rest[0] && paragraphs[i].id !== rest[0]) continue;
        const t = await voiceParagraph(slug, meta, paragraphs[i], paragraphs[i - 1], paragraphs[i + 1]);
        console.log(`${t.paragraphId}: ${t.duration.toFixed(2)} s, ${t.words.length} words`);
      }
      break;
    }
    case "wind":
      console.log(await synthWindBed(slug, Number(rest[0]) || 180));
      break;
    case "sfx":
      console.log(await generateSfx(slug, rest[0], rest.slice(2).join(" "), Number(rest[1])));
      break;
    case "sound-design":
      await soundDesign(slug, { generate: rest.includes("--generate"), yes: rest.includes("--yes"), log: console.log });
      break;
    case "search":
      for (const c of await searchCommons([slug, ...rest].join(" "), 12)) console.log(`${c.width}x${c.height}  ${c.license}  ${c.descriptionUrl}`);
      break;
    case "import": {
      const [id, ...q] = rest;
      const [c] = await searchCommons(q.join(" "), 1);
      if (!c) throw new Error("no match");
      console.log(await importCommons(slug, id, c));
      break;
    }
    case "depth":
      await depthForProject(slug, rest.length ? rest : undefined);
      break;
    case "frame":
      console.log(await renderFrame(slug, Number(rest[0]), rest[1] ?? join(PROJECTS, "..", "renders", `${slug}-f${rest[0]}.png`)));
      break;
    case "render": {
      const quality = (rest.find((r) => /p$/.test(r)) as "1080p" | "2160p") ?? "1080p";
      const si = rest.indexOf("--scene");
      const r = await renderFilm(slug, { quality, scenes: si >= 0 ? [rest[si + 1]] : undefined });
      console.log(r.file);
      console.log(r.chunks.map((c) => `${c.index}:${c.reused ? "reused" : "rendered"}`).join(" "));
      break;
    }
    default:
      console.log(usage);
  }
};

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
