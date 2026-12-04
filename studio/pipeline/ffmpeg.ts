import { spawn } from "node:child_process";

export const run = (cmd: string, args: string[], wantStderr = false) =>
  new Promise<string>((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => (code === 0 ? resolve(wantStderr ? err : out) : reject(new Error(`${cmd} exited ${code}: ${err.slice(-1500)}`))));
  });

export const probeDuration = async (file: string) =>
  Number((await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file])).trim());
