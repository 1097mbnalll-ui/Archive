import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, p, useJobs, useLoad, type Job, type ProjectData, type ResolvedProject, type Services } from "./api";
import { go } from "./App";
import { ImagesTab } from "./tabs/Images";
import { PreviewTab } from "./tabs/Preview";
import { ResearchTab } from "./tabs/Research";
import { ScenesTab } from "./tabs/Scenes";
import { ScriptTab } from "./tabs/Script";
import { SoundTab } from "./tabs/Sound";

const TABS: [string, string][] = [
  ["research", "البحث"],
  ["script", "النص"],
  ["scenes", "المشاهد"],
  ["images", "الصور"],
  ["sound", "الصوت"],
  ["preview", "المعاينة والتصدير"],
];

export type Ctx = {
  slug: string;
  data: ProjectData;
  reload: () => Promise<void>;
  resolved: { resolved: ResolvedProject; ambience: string | null } | null;
  reloadResolved: () => Promise<void>;
  services: Services | null;
  track: (j: Job) => void;
  busy: (kind?: string) => boolean;
};

const ProjectCtx = createContext<Ctx | null>(null);
export const useProject = () => useContext(ProjectCtx)!;

export const ProjectView: React.FC<{ slug: string; tab: string }> = ({ slug, tab }) => {
  const project = useLoad<ProjectData>(p(slug));
  const resolved = useLoad<{ resolved: ResolvedProject; ambience: string | null }>(`${p(slug)}/resolved`);
  const services = useLoad<Services>("/api/status");
  const reloadAll = useCallback(async () => {
    await Promise.all([project.reload(), resolved.reload()]);
  }, [project.reload, resolved.reload]);
  const { jobs, track, dismiss, busy } = useJobs(() => void reloadAll());

  useEffect(() => {
    if (project.data) document.title = `${project.data.meta.title} — الاستوديو`;
  }, [project.data]);

  if (project.error) return <div className="page error">{project.error}</div>;
  if (!project.data) return <div className="page muted">…</div>;

  const ctx: Ctx = {
    slug,
    data: project.data,
    reload: reloadAll,
    resolved: resolved.data,
    reloadResolved: resolved.reload,
    services: services.data,
    track,
    busy,
  };

  return (
    <ProjectCtx.Provider value={ctx}>
      <div className="topbar">
        <a className="brand" href="#/">
          المشاريع
        </a>
        <h1 className="prose" style={{ fontSize: 22 }}>
          {project.data.meta.title}
        </h1>
        <nav className="tabs">
          {TABS.map(([id, label]) => (
            <a key={id} href={`#/p/${encodeURIComponent(slug)}/${id}`} className={tab === id ? "active" : ""}>
              {label}
            </a>
          ))}
        </nav>
      </div>
      <div className="page">
        {tab === "research" ? <ResearchTab /> : null}
        {tab === "script" ? <ScriptTab /> : null}
        {tab === "scenes" ? <ScenesTab /> : null}
        {tab === "images" ? <ImagesTab /> : null}
        {tab === "sound" ? <SoundTab /> : null}
        {tab === "preview" ? <PreviewTab /> : null}
        {!TABS.some(([id]) => id === tab) ? (
          <button onClick={() => go(slug, "research")}>العودة</button>
        ) : null}
      </div>
      <div className="jobs">
        {jobs.map((j) => (
          <div key={j.id} className="job">
            <div className="row">
              <span className="grow">{j.label}</span>
              {j.status === "done" ? <span className="ok">تم</span> : null}
              {j.status === "error" ? <span className="bad">تعذّر</span> : null}
              {j.status === "queued" ? <span className="muted">في الانتظار</span> : null}
              {j.status === "done" || j.status === "error" ? (
                <button className="small ghost" onClick={() => dismiss(j.id)}>
                  ×
                </button>
              ) : null}
            </div>
            {j.status === "running" ? (
              <>
                <div className="muted small">
                  {stageName(j.stage)} {j.detail ? `· ${j.detail}` : ""}
                </div>
                <div className="bar">
                  <div style={{ width: `${Math.round(j.progress * 100)}%` }} />
                </div>
              </>
            ) : null}
            {j.error ? <div className="error small ltr">{j.error}</div> : null}
          </div>
        ))}
      </div>
    </ProjectCtx.Provider>
  );
};

const stageName = (s: string) =>
  ({ bundle: "تجهيز", picture: "الصورة", assemble: "تجميع", sound: "مزج الصوت", done: "انتهى", voice: "تعليق", depth: "خريطة العمق", download: "تنزيل", generate: "توليد", store: "حفظ" })[s] ?? s;

/** POST that starts a job, tracked in the corner list. */
export const useStart = () => {
  const { track } = useProject();
  const [error, setError] = useState<string | null>(null);
  const start = async (url: string, body?: unknown | FormData) => {
    setError(null);
    try {
      const job = body instanceof FormData ? await api.form<Job>(url, body) : await api.send<Job>("POST", url, body ?? {});
      track(job);
      return job;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  };
  return { start, error };
};
