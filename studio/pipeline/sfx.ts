import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { run } from "./ffmpeg";
import { projectDir } from "./paths";

// Sound design. Specific effects (paper, footsteps, camels) come from the
// ElevenLabs sound-effects model; the wind bed can also be synthesised so a
// project always has an atmosphere, even before any key is configured.

const key = () => process.env.ELEVENLABS_API_KEY ?? "proxy-injected";

export const generateSfx = async (slug: string, name: string, prompt: string, seconds: number, influence = 0.45) => {
  const res = await fetch("https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_192", {
    method: "POST",
    headers: { "xi-api-key": key(), "Content-Type": "application/json" },
    body: JSON.stringify({ text: prompt, duration_seconds: seconds, prompt_influence: influence }),
  });
  if (!res.ok) throw new Error(`ElevenLabs SFX ${name}: ${res.status} ${await res.text()}`);
  const dir = join(projectDir(slug), "audio", "sfx");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${name}.mp3`), Buffer.from(await res.arrayBuffer()));
  return `${slug}/audio/sfx/${name}.mp3`;
};

/**
 * Desert wind, synthesised: two decorrelated brown-noise channels, band-limited,
 * with slow independent gusts and a faint high "hiss" of moving sand.
 */
export const synthWindBed = async (slug: string, seconds = 90) => {
  const dir = join(projectDir(slug), "audio", "ambience");
  await mkdir(dir, { recursive: true });
  const out = join(dir, "bed.wav");
  const graph = [
    `anoisesrc=color=brown:amplitude=0.9:seed=11:d=${seconds}[b1]`,
    `anoisesrc=color=brown:amplitude=0.9:seed=29:d=${seconds}[b2]`,
    `anoisesrc=color=pink:amplitude=0.25:seed=47:d=${seconds}[p]`,
    `[b1]highpass=f=45,lowpass=f=520,volume='0.55+0.3*sin(2*PI*0.071*t)+0.15*sin(2*PI*0.23*t+1.3)':eval=frame[l]`,
    `[b2]highpass=f=45,lowpass=f=480,volume='0.55+0.3*sin(2*PI*0.063*t+0.7)+0.15*sin(2*PI*0.19*t+2.1)':eval=frame[r]`,
    `[p]highpass=f=2500,lowpass=f=7000,volume='0.35*pow(max(0,sin(2*PI*0.071*t)),2)':eval=frame,asplit[pl][pr]`,
    `[l][pl]amix=inputs=2:normalize=0[lm]`,
    `[r][pr]amix=inputs=2:normalize=0[rm]`,
    `[lm][rm]join=inputs=2:channel_layout=stereo,afade=t=in:d=2,volume=0.8,alimiter=limit=0.7[out]`,
  ].join(";");
  await run("ffmpeg", ["-v", "error", "-y", "-filter_complex", graph, "-map", "[out]", "-ar", "48000", out]);
  return `${slug}/audio/ambience/bed.wav`;
};
