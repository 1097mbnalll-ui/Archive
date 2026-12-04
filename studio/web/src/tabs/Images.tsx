import { useState } from "react";
import { api, p, type Candidate, type ImageAsset } from "../api";
import { useProject, useStart } from "../ProjectView";

export const ORIGIN: Record<ImageAsset["origin"], string> = {
  commons: "صورة موثّقة المصدر",
  upload: "مرفوعة",
  generated: "مولّدة — توضيحية",
  procedural: "مرسومة برمجيًا",
};

export const thumb = (slug: string, id: string, depth = false) => `${p(slug)}/thumb/${id}${depth ? "?depth=1" : ""}`;

const suggestId = (s: string) =>
  s
    .toLowerCase()
    .replace(/^file:/, "")
    .replace(/\.[a-z]+$/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);

// The image library. Every picture keeps its provenance and licence; a
// generated picture is labelled as an illustration on screen, never a record.
export const ImagesTab: React.FC = () => {
  const { slug, data, reload, services, busy } = useProject();
  const { start, error } = useStart();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Candidate[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const [ids, setIds] = useState<Record<string, string>>({});
  const [up, setUp] = useState({ id: "", author: "", license: "", kind: "photo", file: null as File | null });
  const [gen, setGen] = useState({ id: "", prompt: "" });
  const [showDepth, setShowDepth] = useState(false);

  const used = new Set(
    data.scenes.scenes.flatMap((s) => s.shots.flatMap((sh) => (sh.kind === "plate" ? [sh.image] : sh.kind === "title" && sh.background ? [sh.background] : []))),
  );
  const taken = new Set(data.images.map((a) => a.id));

  const search = async () => {
    setSearching(true);
    setSearchErr(null);
    try {
      setResults(await api.get<Candidate[]>(`/api/commons/search?q=${encodeURIComponent(q)}`));
    } catch (e) {
      setSearchErr((e as Error).message);
    } finally {
      setSearching(false);
    }
  };

  const oa = services?.openai;

  return (
    <>
      <div className="panel">
        <div className="row">
          <h2 className="grow">مكتبة الصور ({data.images.length})</h2>
          <label className="row small muted">
            <input type="checkbox" checked={showDepth} onChange={(e) => setShowDepth(e.target.checked)} /> عرض خرائط العمق
          </label>
        </div>
        <div className="spacer" />
        <div className="grid">
          {data.images.map((a) => (
            <div key={a.id} className="card">
              <img src={thumb(slug, a.id, showDepth && Boolean(a.depth))} alt={a.title} loading="lazy" />
              <div className="body">
                <div className="row">
                  <strong className="ltr grow">{a.id}</strong>
                  <span className={a.origin === "generated" ? "badge warn" : "badge muted"}>{ORIGIN[a.origin]}</span>
                </div>
                <div className="muted">{a.credit}</div>
                <div className="muted ltr">
                  {a.width}×{a.height}
                  {a.license ? ` · ${a.license}` : ""}
                </div>
                <div className="row">
                  {a.depth ? <span className="ok">عمق ✓</span> : <span className="warn">بلا عمق</span>}
                  {used.has(a.file) ? <span className="muted">مستخدمة</span> : null}
                  <span className="grow" />
                  {a.sourceUrl ? (
                    <a href={a.sourceUrl} target="_blank" rel="noreferrer">
                      المصدر
                    </a>
                  ) : null}
                  <button className="small" disabled={busy("depth")} onClick={() => start(`${p(slug)}/images/${a.id}/depth`)}>
                    {a.depth ? "أعد العمق" : "احسب العمق"}
                  </button>
                </div>
                <input
                  defaultValue={a.credit}
                  title="النص الظاهر على الشاشة"
                  onBlur={async (e) => {
                    if (e.target.value !== a.credit) {
                      await api.send("PUT", `${p(slug)}/images/${a.id}`, { credit: e.target.value });
                      await reload();
                    }
                  }}
                />
              </div>
            </div>
          ))}
        </div>
        {error ? <p className="error">{error}</p> : null}
      </div>

      <div className="panel">
        <h2>بحث في Wikimedia Commons</h2>
        <p className="muted small">تُعرض الصور ذات التراخيص الحرة فقط (ملك عام، CC0، CC BY، CC BY-SA). البحث بالإنجليزية يعطي نتائج أكثر.</p>
        <div className="row">
          <input className="grow" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && q.trim() && search()} placeholder="مثال: Sarawat mountains / cracked earth drought" />
          <button className="primary" disabled={!q.trim() || searching} onClick={search}>
            {searching ? "…" : "بحث"}
          </button>
        </div>
        {searchErr ? <p className="error">{searchErr}</p> : null}
        {results && !results.length ? <p className="muted">لا نتائج بترخيص حر وبدقة كافية.</p> : null}
        <div className="spacer" />
        <div className="grid">
          {results?.map((c) => {
            const id = ids[c.descriptionUrl] ?? suggestId(c.title);
            return (
              <div key={c.descriptionUrl} className="card">
                <img src={c.thumb} alt={c.title} loading="lazy" />
                <div className="body">
                  <div className="ltr small">{c.title.replace(/^File:/, "")}</div>
                  <div className="muted ltr">
                    {c.width}×{c.height} · {c.license}
                  </div>
                  <div className="muted">{c.author}</div>
                  <div className="row">
                    <input className="ltr grow" value={id} onChange={(e) => setIds({ ...ids, [c.descriptionUrl]: e.target.value })} />
                    <button className="small" disabled={!id || taken.has(id)} onClick={() => start(`${p(slug)}/images/commons`, { id, candidate: c })}>
                      استيراد
                    </button>
                  </div>
                  {taken.has(id) ? <span className="warn">المعرّف مستخدم: غيّره، أو سيُستبدل الأصل</span> : null}
                  <a href={c.descriptionUrl} target="_blank" rel="noreferrer">
                    صفحة الملف
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="split" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <div className="panel">
          <h2>رفع صورة</h2>
          <div className="spacer" />
          <div className="col">
            <input key={up.file ? "picked" : "empty"} type="file" accept="image/*" onChange={(e) => setUp({ ...up, file: e.target.files?.[0] ?? null, id: up.id || suggestId(e.target.files?.[0]?.name ?? "") })} />
            <div className="fields">
              <label className="field">
                المعرّف
                <input className="ltr" value={up.id} onChange={(e) => setUp({ ...up, id: e.target.value })} />
              </label>
              <label className="field">
                النوع
                <select value={up.kind} onChange={(e) => setUp({ ...up, kind: e.target.value })}>
                  <option value="photo">صورة حقيقية / وثيقة</option>
                  <option value="illustration">رسم توضيحي</option>
                </select>
              </label>
              <label className="field grow">
                المصوّر أو المصدر
                <input value={up.author} onChange={(e) => setUp({ ...up, author: e.target.value })} />
              </label>
              <label className="field">
                الترخيص
                <input value={up.license} onChange={(e) => setUp({ ...up, license: e.target.value })} placeholder="مثال: CC BY 4.0" />
              </label>
            </div>
            <div className="row">
              <button
                className="primary"
                disabled={!up.file || !up.id}
                onClick={() => {
                  const fd = new FormData();
                  fd.append("image", up.file!);
                  for (const k of ["id", "author", "license", "kind"] as const) fd.append(k, up[k]);
                  void start(`${p(slug)}/images/upload`, fd);
                  setUp({ id: "", author: "", license: "", kind: "photo", file: null });
                }}
              >
                رفع وحساب العمق
              </button>
              {up.id && taken.has(up.id) ? <span className="warn small">سيستبدل الصورة الموجودة بهذا المعرّف</span> : null}
            </div>
          </div>
        </div>

        <div className="panel">
          <h2>توليد صورة توضيحية (OpenAI)</h2>
          <p className="muted small">
            تُكتب على الشاشة «صورة توضيحية مولّدة». يُضاف إلى كل وصف تلقائيًا: بلا وجوه ظاهرة، وبلا تجسيد لأي نبي. التكلفة التقريبية 0.04–0.20$ للصورة.
          </p>
          {oa && !oa.ok ? <p className="notice bad">OpenAI: {oa.message}</p> : null}
          <div className="col">
            <label className="field">
              المعرّف
              <input className="ltr" value={gen.id} onChange={(e) => setGen({ ...gen, id: e.target.value })} />
            </label>
            <label className="field">
              الوصف (بالإنجليزية أدق)
              <textarea rows={4} className="ltr" value={gen.prompt} onChange={(e) => setGen({ ...gen, prompt: e.target.value })} />
            </label>
            <button className="primary" disabled={!oa?.ok || !gen.id || gen.prompt.trim().length < 10 || busy("image")} onClick={() => start(`${p(slug)}/images/generate`, gen)}>
              توليد
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
