import { useEffect, useState } from "react";
import { api, p, type Research } from "../api";
import { useProject } from "../ProjectView";

export const GRADES = ["ثابت", "حسن", "مختلف فيه", "ضعيف", "غير متحقق"];
export const gradeClass = (g: string) => `badge g-${g.split(" ")[0]}`;

// Review of the historical research: every claim carries a grade and the
// sources it rests on. The script links to these claims, so a weak report is
// visible wherever it is used.
export const ResearchTab: React.FC = () => {
  const { slug, data, reload } = useProject();
  const [r, setR] = useState<Research>(data.research);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  useEffect(() => {
    setR(data.research);
    setDirty(false);
  }, [data.research]);

  const sources = r.sources ?? [];
  const claims = r.claims ?? [];
  const src = new Map(sources.map((s) => [s.id, s]));
  const update = (next: Research) => {
    setR(next);
    setDirty(true);
  };
  const setClaim = (i: number, patch: Partial<NonNullable<Research["claims"]>[number]>) =>
    update({ ...r, claims: claims.map((c, k) => (k === i ? { ...c, ...patch } : c)) });
  const setSource = (i: number, patch: Partial<NonNullable<Research["sources"]>[number]>) =>
    update({ ...r, sources: sources.map((s, k) => (k === i ? { ...s, ...patch } : s)) });
  const nextId = (prefix: string, ids: string[]) => {
    let n = ids.length + 1;
    while (ids.includes(`${prefix}${n}`)) n++;
    return `${prefix}${n}`;
  };

  const save = async () => {
    try {
      await api.send("PUT", `${p(slug)}/research`, r);
      setMsg("حُفظ.");
      await reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const counts = GRADES.map((g) => [g, claims.filter((c) => c.grade === g).length] as const).filter(([, n]) => n);
  const shown = claims.map((c, i) => [c, i] as const).filter(([c]) => !filter || c.grade === filter);

  return (
    <>
      <div className="panel">
        <div className="row">
          <h2 className="grow">{r.topic ?? "البحث التاريخي"}</h2>
          {msg ? <span className="muted small">{msg}</span> : null}
          <button className="primary" disabled={!dirty} onClick={save}>
            حفظ البحث
          </button>
        </div>
        {r.method ? <p className="muted small">{r.method}</p> : null}
        <div className="row">
          <button className={filter ? "small" : "small primary"} onClick={() => setFilter("")}>
            الكل ({claims.length})
          </button>
          {counts.map(([g, n]) => (
            <button key={g} className="small" onClick={() => setFilter(g)}>
              <span className={gradeClass(g)}>{g}</span> {n}
            </button>
          ))}
        </div>
      </div>

      <div className="panel">
        <div className="row">
          <h2 className="grow">الأخبار ودرجتها</h2>
          <button
            onClick={() =>
              update({ ...r, claims: [...claims, { id: nextId("c", claims.map((c) => c.id)), text: "", grade: "غير متحقق", sourceIds: [] }] })
            }
          >
            خبر جديد
          </button>
        </div>
        <table>
          <thead>
            <tr>
              <th style={{ width: 48 }}>#</th>
              <th>الخبر</th>
              <th style={{ width: 140 }}>الدرجة</th>
              <th style={{ width: 280 }}>المصادر</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(([c, i]) => (
              <tr key={c.id}>
                <td className="muted ltr">{c.id}</td>
                <td>
                  <textarea rows={2} value={c.text} onChange={(e) => setClaim(i, { text: e.target.value })} />
                  {c.quote ? <div className="prose" style={{ fontSize: 17, color: "var(--muted)" }}>«{c.quote}»</div> : null}
                  {c.location ? <div className="muted small">{c.location}</div> : null}
                  <details>
                    <summary className="muted small">ملاحظات المحقق</summary>
                    <textarea rows={3} value={c.notes ?? ""} onChange={(e) => setClaim(i, { notes: e.target.value })} />
                  </details>
                </td>
                <td>
                  <select value={c.grade} onChange={(e) => setClaim(i, { grade: e.target.value })}>
                    {GRADES.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                  <div style={{ marginTop: 6 }}>
                    <span className={gradeClass(c.grade)}>{c.grade}</span>
                  </div>
                </td>
                <td className="small">
                  {(c.sourceIds ?? []).map((id) => (
                    <div key={id}>
                      <span className="muted ltr">{id}</span> {src.get(id)?.title ?? "؟"}
                      {src.get(id)?.author ? <span className="muted"> — {src.get(id)?.author}</span> : null}
                    </div>
                  ))}
                  <input
                    className="ltr"
                    style={{ width: "100%", marginTop: 4 }}
                    placeholder="s1, s2"
                    value={(c.sourceIds ?? []).join(", ")}
                    onChange={(e) => setClaim(i, { sourceIds: e.target.value.split(/[,\s]+/).filter(Boolean) })}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="panel">
        <div className="row">
          <h2 className="grow">المصادر ({sources.length})</h2>
          <button onClick={() => update({ ...r, sources: [...sources, { id: nextId("s", sources.map((s) => s.id)), title: "" }] })}>مصدر جديد</button>
        </div>
        <table>
          <tbody>
            {sources.map((s, i) => (
              <tr key={s.id}>
                <td className="muted ltr" style={{ width: 48 }}>
                  {s.id}
                </td>
                <td>
                  <div className="fields">
                    <label className="field grow">
                      الكتاب
                      <input value={s.title} onChange={(e) => setSource(i, { title: e.target.value })} />
                    </label>
                    <label className="field">
                      المؤلف
                      <input value={s.author ?? ""} onChange={(e) => setSource(i, { author: e.target.value })} />
                    </label>
                    <label className="field" style={{ width: 90 }}>
                      الوفاة
                      <input value={s.death ?? ""} onChange={(e) => setSource(i, { death: e.target.value })} />
                    </label>
                    <label className="field grow">
                      الرابط
                      <input className="ltr" value={s.url ?? ""} onChange={(e) => setSource(i, { url: e.target.value })} />
                    </label>
                  </div>
                  {s.notes ? <div className="muted small">{s.notes}</div> : null}
                </td>
                <td style={{ width: 60 }}>
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer">
                      فتح
                    </a>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {r.glossary?.length ? (
        <div className="panel">
          <h2>غريب الألفاظ</h2>
          <table>
            <tbody>
              {r.glossary.map((g, i) => (
                <tr key={i}>
                  <td className="prose" style={{ width: 180 }}>
                    {g.vocalized ?? g.word}
                  </td>
                  <td>{g.meaning}</td>
                  <td className="muted small" style={{ width: 200 }}>
                    {g.sourceId ? src.get(g.sourceId)?.title : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {r.texts?.length ? (
        <div className="panel">
          <h2>النصوص المنقولة</h2>
          {r.texts.map((t) => (
            <details key={t.id} style={{ marginTop: 8 }}>
              <summary>{t.title}</summary>
              <p className="prose">{t.text}</p>
              {t.notes ? <p className="muted small">{t.notes}</p> : null}
            </details>
          ))}
        </div>
      ) : null}
    </>
  );
};
