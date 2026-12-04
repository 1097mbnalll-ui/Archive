import { useEffect, useState } from "react";
import { api, fileUrl, p, type Script } from "../api";
import { useProject, useStart } from "../ProjectView";
import { gradeClass } from "./Research";

// The narration, paragraph by paragraph. Each paragraph is voiced on its own
// and carries the research claims it relies on, with their grades in view.
export const ScriptTab: React.FC = () => {
  const { slug, data, reload, services, busy } = useProject();
  const { start, error } = useStart();
  const [s, setS] = useState<Script>(data.script);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    setS(data.script);
    setDirty(false);
  }, [data.script]);

  const claims = new Map((data.research.claims ?? []).map((c) => [c.id, c]));
  const edit = (i: number, patch: Partial<Script["paragraphs"][number]>) => {
    setS({ paragraphs: s.paragraphs.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
    setDirty(true);
  };
  const move = (i: number, d: number) => {
    const ps = [...s.paragraphs];
    const [x] = ps.splice(i, 1);
    ps.splice(i + d, 0, x);
    setS({ paragraphs: ps });
    setDirty(true);
  };
  const add = () => {
    let n = s.paragraphs.length + 1;
    while (s.paragraphs.some((x) => x.id === `p${n}`)) n++;
    setS({ paragraphs: [...s.paragraphs, { id: `p${n}`, text: "", claimIds: [] }] });
    setDirty(true);
  };
  const remove = (i: number) => {
    const used = data.scenes.scenes.filter((sc) => sc.paragraphId === s.paragraphs[i].id).map((sc) => sc.title);
    if (used.length && !confirm(`هذه الفقرة مرتبطة بالمشهد: ${used.join("، ")}. حذفها يترك المشهد بلا تعليق. متابعة؟`)) return;
    setS({ paragraphs: s.paragraphs.filter((_, k) => k !== i) });
    setDirty(true);
  };
  const save = async () => {
    try {
      await api.send("PUT", `${p(slug)}/script`, s);
      setMsg("حُفظ. الفقرات التي تغيّر نصها تحتاج تعليقًا جديدًا.");
      await reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const el = services?.elevenlabs;
  const voiceBlocked = !el?.ok
    ? `ElevenLabs: ${el?.message ?? "جارٍ الفحص…"}`
    : !data.meta.voice.voiceId
      ? "اختر صوت الراوي من تبويب «الصوت» أولًا."
      : dirty
        ? "احفظ النص أولًا."
        : null;
  const words = s.paragraphs.reduce((n, x) => n + x.text.split(/\s+/).filter(Boolean).length, 0);
  const chars = s.paragraphs.reduce((n, x) => n + x.text.length, 0);

  return (
    <>
      <div className="panel">
        <div className="row">
          <h2 className="grow">نص التعليق</h2>
          <span className="muted small">
            {s.paragraphs.length} فقرات · {words} كلمة · {chars} حرفًا (تكلفة الصوت تُحسب بالأحرف)
          </span>
          {msg ? <span className="muted small">{msg}</span> : null}
          <button onClick={add}>فقرة جديدة</button>
          <button className="primary" disabled={!dirty} onClick={save}>
            حفظ النص
          </button>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button
            disabled={Boolean(voiceBlocked) || busy("voice") || !s.paragraphs.length}
            onClick={() => start(`${p(slug)}/voice`, { paragraphs: s.paragraphs.filter((x) => !data.voice[x.id]?.fresh).map((x) => x.id) })}
          >
            توليد التعليق لكل الفقرات التي تحتاجه
          </button>
          {voiceBlocked ? <span className="notice">{voiceBlocked}</span> : null}
          {error ? <span className="error">{error}</span> : null}
        </div>
        <p className="muted small">
          اكتب الأسماء والألفاظ الغريبة مشكولة ليقرأها الراوي صحيحة، واكتب «صلّى اللهُ عليه وسلّم» كاملة بدل الرمز. حتى يُولَّد الصوت يُقدَّر
          التوقيت تقديرًا، ويُستبدل بالتوقيت المقيس من الصوت بعد توليده.
        </p>
      </div>

      {s.paragraphs.map((x, i) => {
        const v = data.voice[x.id];
        const changed = data.script.paragraphs.find((o) => o.id === x.id)?.text !== x.text;
        const scenes = data.scenes.scenes.filter((sc) => sc.paragraphId === x.id);
        return (
          <div key={x.id} className="panel">
            <div className="row">
              <strong className="ltr">{x.id}</strong>
              {scenes.length ? <span className="muted small">المشهد: {scenes.map((sc) => sc.title).join("، ")}</span> : <span className="warn small">غير مرتبطة بمشهد</span>}
              <span className="grow" />
              {!v ? <span className="muted small">بلا صوت (توقيت تقديري)</span> : v.fresh && !changed ? <span className="ok small">صوت مطابق · {v.duration.toFixed(1)} ث</span> : <span className="warn small">الصوت قديم: تغيّر النص أو الإعدادات</span>}
              <button className="small ghost" disabled={i === 0} onClick={() => move(i, -1)} title="إلى أعلى">
                ↑
              </button>
              <button className="small ghost" disabled={i === s.paragraphs.length - 1} onClick={() => move(i, 1)} title="إلى أسفل">
                ↓
              </button>
              <button className="small ghost danger" onClick={() => remove(i)}>
                حذف
              </button>
            </div>
            <textarea className="prose" rows={Math.max(3, Math.ceil(x.text.length / 90))} value={x.text} onChange={(e) => edit(i, { text: e.target.value })} />
            <div className="fields" style={{ marginTop: 8 }}>
              <label className="field grow">
                توجيه الأداء (لا يُقرأ)
                <input value={x.direction ?? ""} onChange={(e) => edit(i, { direction: e.target.value })} placeholder="مثال: هادئ، يتمهّل عند الأسماء" />
              </label>
              <label className="field">
                الأخبار المستند إليها
                <input className="ltr" value={(x.claimIds ?? []).join(", ")} onChange={(e) => edit(i, { claimIds: e.target.value.split(/[,\s]+/).filter(Boolean) })} />
              </label>
            </div>
            <div className="col" style={{ marginTop: 8 }}>
              {(x.claimIds ?? []).map((id) => {
                const c = claims.get(id);
                return (
                  <div key={id} className="small row" style={{ flexWrap: "nowrap" }}>
                    <span className="muted ltr">{id}</span>
                    {c ? <span className={gradeClass(c.grade)}>{c.grade}</span> : <span className="bad">غير موجود في البحث</span>}
                    <span className="muted">{c?.text}</span>
                  </div>
                );
              })}
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              {v ? <audio controls preload="none" src={fileUrl(v.file)} style={{ height: 32 }} /> : null}
              <button className="small" disabled={Boolean(voiceBlocked) || busy("voice")} onClick={() => start(`${p(slug)}/voice`, { paragraphs: [x.id] })}>
                {v ? "أعد توليد صوت الفقرة" : "ولّد صوت الفقرة"}
              </button>
              <label className="small muted row" style={{ gap: 6 }}>
                أو ارفع تسجيلك:
                <input
                  type="file"
                  accept="audio/*"
                  disabled={!el?.ok || dirty}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const fd = new FormData();
                    fd.append("audio", f);
                    void start(`${p(slug)}/voice/${x.id}/recording`, fd);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </div>
        );
      })}
    </>
  );
};
