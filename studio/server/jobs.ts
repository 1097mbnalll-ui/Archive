import { randomUUID } from "node:crypto";

// Long operations (narration, image generation, depth, export) run as jobs the
// UI polls. Exports are serialised: one render at a time, the rest wait.

export type Job = {
  id: string;
  kind: string;
  slug: string;
  label: string;
  status: "queued" | "running" | "done" | "error";
  progress: number;
  stage: string;
  detail?: string;
  error?: string;
  result?: unknown;
  startedAt: string;
  finishedAt?: string;
};

export type Report = (p: { stage?: string; progress?: number; detail?: string }) => void;

const jobs = new Map<string, Job>();
let renderChain: Promise<unknown> = Promise.resolve();

export const startJob = (
  kind: string,
  slug: string,
  label: string,
  work: (report: Report) => Promise<unknown>,
  opts: { exclusive?: boolean } = {},
): Job => {
  const job: Job = { id: randomUUID(), kind, slug, label, status: "queued", progress: 0, stage: "", startedAt: new Date().toISOString() };
  jobs.set(job.id, job);
  const report: Report = (p) => {
    if (p.stage !== undefined) job.stage = p.stage;
    if (p.progress !== undefined) job.progress = Math.max(0, Math.min(1, p.progress));
    if (p.detail !== undefined) job.detail = p.detail;
  };
  const run = async () => {
    job.status = "running";
    try {
      job.result = await work(report);
      job.status = "done";
      job.progress = 1;
    } catch (e) {
      job.status = "error";
      job.error = e instanceof Error ? e.message : String(e);
      console.error(`[job ${kind}]`, e);
    } finally {
      job.finishedAt = new Date().toISOString();
    }
  };
  if (opts.exclusive) renderChain = renderChain.then(run, run);
  else void run();
  return job;
};

export const getJob = (id: string) => jobs.get(id) ?? null;

export const listJobs = (slug?: string) =>
  [...jobs.values()].filter((j) => !slug || j.slug === slug).sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 30);
