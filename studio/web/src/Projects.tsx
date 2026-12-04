import { useState } from "react";
import { api, useLoad, type ProjectMeta } from "./api";
import { go } from "./App";

export const SIZES: { label: string; width: number; height: number }[] = [
  { label: "أفقي 16:9 — ‎1920×1080", width: 1920, height: 1080 },
  { label: "عمودي 9:16 — ‎1080×1920", width: 1080, height: 1920 },
  { label: "مربع 1:1 — ‎1080×1080", width: 1080, height: 1080 },
];

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

export const Projects: React.FC = () => {
  const { data, error } = useLoad<ProjectMeta[]>("/api/projects");
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState(2);
  const [size, setSize] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setErr(null);
    try {
      const m = await api.send<ProjectMeta>("POST", "/api/projects", {
        title,
        targetSeconds: Math.round(minutes * 60),
        width: SIZES[size].width,
        height: SIZES[size].height,
      });
      go(m.slug, "research");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="topbar">
        <h1>استوديو الوثائقيات التاريخية</h1>
      </div>
      <div className="page" style={{ maxWidth: 980 }}>
        <div className="panel">
          <h2>مشروع جديد</h2>
          <div className="spacer" />
          <div className="fields">
            <label className="field grow">
              عنوان القصة
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: وفادة بني نهد على رسول الله ﷺ" />
            </label>
            <label className="field">
              المدة المستهدفة (دقائق)
              <input type="number" min={0.5} max={30} step={0.5} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
            </label>
            <label className="field">
              الأبعاد
              <select value={size} onChange={(e) => setSize(Number(e.target.value))}>
                {SIZES.map((s, i) => (
                  <option key={i} value={i}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <button className="primary" disabled={!title.trim() || busy} onClick={create}>
              إنشاء
            </button>
          </div>
          {err ? <p className="error">{err}</p> : null}
          <p className="muted small">
            المدة المستهدفة دليلٌ للكاتب؛ أما طول الفيلم الفعلي فيتبع التعليق الصوتي. التصميم الأساسي للقطات مبني على 16:9.
          </p>
        </div>

        <div className="panel">
          <h2>المشاريع</h2>
          <div className="spacer" />
          {error ? <p className="error">{error}</p> : null}
          {data && !data.length ? <p className="muted">لا مشاريع بعد.</p> : null}
          <div className="list">
            {data?.map((m) => (
              <div key={m.slug} className="item" onClick={() => go(m.slug, "research")}>
                <span className="grow prose" style={{ fontSize: 19 }}>
                  {m.title}
                </span>
                <span className="muted small ltr">
                  {m.width}×{m.height} · {fmt(m.targetSeconds)}
                </span>
                <span className="muted small">{new Date(m.updatedAt).toLocaleDateString("ar")}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
};
