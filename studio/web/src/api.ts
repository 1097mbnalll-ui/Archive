import { useCallback, useEffect, useRef, useState } from "react";
import type { ImageAsset } from "../../pipeline/images";
import type { Candidate } from "../../pipeline/images";
import type { ProjectMeta, ResolvedProject, Scenes, Script } from "../../shared/types";

export type { Candidate, ImageAsset };

export type Research = {
  topic?: string;
  method?: string;
  sources?: { id: string; title: string; author?: string; death?: string; url?: string; notes?: string; edition?: string }[];
  claims?: { id: string; text: string; grade: string; sourceIds?: string[]; quote?: string; location?: string; notes?: string }[];
  texts?: { id: string; title: string; text: string; sourceId?: string; notes?: string }[];
  glossary?: { word: string; vocalized?: string; meaning: string; sourceId?: string }[];
  places?: { name: string; lat: number; lon: number; confidence?: string; notes?: string }[];
  [k: string]: unknown;
};

export type ProjectData = {
  meta: ProjectMeta;
  script: Script;
  scenes: Scenes;
  research: Research;
  images: ImageAsset[];
  voice: Record<string, { file: string; duration: number; fresh: boolean } | null>;
  sfx: string[];
  ambience: string | null;
};

export type Job = {
  id: string;
  kind: string;
  label: string;
  status: "queued" | "running" | "done" | "error";
  progress: number;
  stage: string;
  detail?: string;
  error?: string;
  result?: unknown;
};

export type Services = Record<"elevenlabs" | "openai", { ok: boolean; message: string }>;

const handle = async <T>(res: Response): Promise<T> => {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
  return body as T;
};

export const api = {
  get: <T>(url: string) => fetch(url).then((r) => handle<T>(r)),
  send: <T>(method: string, url: string, body?: unknown) =>
    fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => handle<T>(r)),
  form: <T>(url: string, data: FormData) => fetch(url, { method: "POST", body: data }).then((r) => handle<T>(r)),
};

export const p = (slug: string) => `/api/projects/${encodeURIComponent(slug)}`;
export const fileUrl = (rel: string) => `/files/${rel.split("/").map(encodeURIComponent).join("/")}`;

/** Load something once, with a reload handle. */
export const useLoad = <T,>(url: string | null) => {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    if (!url) return;
    try {
      setData(await api.get<T>(url));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [url]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, reload, setData };
};

/** Track jobs started from this page until they finish. */
export const useJobs = (onFinish?: (job: Job) => void) => {
  const [jobs, setJobs] = useState<Job[]>([]);
  const finish = useRef(onFinish);
  finish.current = onFinish;
  useEffect(() => {
    if (!jobs.some((j) => j.status === "queued" || j.status === "running")) return;
    const t = setInterval(async () => {
      const next = await Promise.all(
        jobs.map(async (j) => (j.status === "queued" || j.status === "running" ? await api.get<Job>(`/api/jobs/${j.id}`).catch(() => j) : j)),
      );
      next.forEach((j, i) => {
        if (jobs[i].status !== j.status && (j.status === "done" || j.status === "error")) finish.current?.(j);
      });
      setJobs(next);
    }, 1000);
    return () => clearInterval(t);
  }, [jobs]);
  const track = useCallback((j: Job) => setJobs((prev) => [j, ...prev.filter((x) => x.id !== j.id)].slice(0, 12)), []);
  const dismiss = useCallback((id: string) => setJobs((prev) => prev.filter((x) => x.id !== id)), []);
  return { jobs, track, dismiss, busy: (kind?: string) => jobs.some((j) => (j.status === "queued" || j.status === "running") && (!kind || j.kind === kind)) };
};

export type { ProjectMeta, ResolvedProject, Scenes, Script };
