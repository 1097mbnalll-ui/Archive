import type { PlayerRef } from "@remotion/player";
import { useEffect, useRef, useState } from "react";
import type { CameraMove, Scene, Shot, TransitionKind } from "../../../shared/types";
import { splitWords } from "../../../shared/timeline";
import { api, fileUrl, p, type Scenes } from "../api";
import { FilmPlayer, timecode } from "../FilmPlayer";
import { useProject, useStart } from "../ProjectView";
import { thumb } from "./Images";

const TRANSITIONS: [TransitionKind, string][] = [
  ["cut", "قطع"],
  ["dissolve", "ذوبان"],
  ["dip", "عبور بالظلام"],
  ["ink", "بقعة حبر"],
  ["dust", "غبار"],
];
const KINDS: [Shot["kind"], string][] = [
  ["plate", "صورة بعمق"],
  ["manuscript", "صفحة مخطوطة"],
  ["map", "خريطة"],
  ["isnad", "سلسلة إسناد"],
  ["title", "عنوان"],
];
const EASINGS: [CameraMove["easing"], string][] = [
  ["ease", "ناعمة"],
  ["linear", "ثابتة"],
  ["slow-in", "تبطئ في البداية"],
  ["slow-out", "تبطئ في النهاية"],
];

const num = (v: string, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const uid = (prefix: string, taken: string[]) => {
  let n = taken.length + 1;
  while (taken.includes(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
};

// ── small field helpers ──
const Num: React.FC<{ label: string; value: number | undefined; step?: number; min?: number; max?: number; onChange: (v: number) => void }> = ({ label, value, step = 0.01, min, max, onChange }) => (
  <label className="field">
    {label}
    <input type="number" step={step} min={min} max={max} value={value ?? 0} onChange={(e) => onChange(num(e.target.value))} />
  </label>
);
const Text: React.FC<{ label: string; value: string | undefined; grow?: boolean; onChange: (v: string) => void }> = ({ label, value, grow, onChange }) => (
  <label className={`field${grow ? " grow" : ""}`}>
    {label}
    <input value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
  </label>
);

/** Pick the narration word an event is anchored to. */
const AtWord: React.FC<{ label?: string; words: string[]; value: number | undefined; onChange: (v: number | undefined) => void; allowNone?: boolean }> = ({
  label = "عند الكلمة",
  words,
  value,
  onChange,
  allowNone = true,
}) => (
  <label className="field">
    {label}
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))} style={{ maxWidth: 220 }}>
      {allowNone ? <option value="">— مع بداية اللقطة —</option> : null}
      {words.map((w, i) => (
        <option key={i} value={i}>
          {i} · {w}
        </option>
      ))}
    </select>
  </label>
);

const Camera: React.FC<{ cam: CameraMove; onChange: (c: CameraMove) => void }> = ({ cam, onChange }) => (
  <div className="fields">
    <span className="muted small" style={{ width: 70 }}>
      الكاميرا: من
    </span>
    <Num label="تكبير" value={cam.from.zoom} min={0.5} onChange={(v) => onChange({ ...cam, from: { ...cam.from, zoom: v } })} />
    <Num label="س (أفقي)" value={cam.from.x} min={0} max={1} onChange={(v) => onChange({ ...cam, from: { ...cam.from, x: v } })} />
    <Num label="ص (رأسي)" value={cam.from.y} min={0} max={1} onChange={(v) => onChange({ ...cam, from: { ...cam.from, y: v } })} />
    <span className="muted small">إلى</span>
    <Num label="تكبير" value={cam.to.zoom} min={0.5} onChange={(v) => onChange({ ...cam, to: { ...cam.to, zoom: v } })} />
    <Num label="س" value={cam.to.x} min={0} max={1} onChange={(v) => onChange({ ...cam, to: { ...cam.to, x: v } })} />
    <Num label="ص" value={cam.to.y} min={0} max={1} onChange={(v) => onChange({ ...cam, to: { ...cam.to, y: v } })} />
    <label className="field">
      الحركة
      <select value={cam.easing} onChange={(e) => onChange({ ...cam, easing: e.target.value as CameraMove["easing"] })}>
        {EASINGS.map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
    </label>
  </div>
);

const defaultCam = (): CameraMove => ({ from: { zoom: 1.1, x: 0.5, y: 0.5 }, to: { zoom: 1.25, x: 0.5, y: 0.5 }, easing: "ease" });

export const ScenesTab: React.FC = () => {
  const { slug, data, reload, resolved, busy } = useProject();
  const { start, error } = useStart();
  const [s, setS] = useState<Scenes>(data.scenes);
  const [dirty, setDirty] = useState(false);
  const [sel, setSel] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const player = useRef<PlayerRef>(null);

  useEffect(() => {
    setS(data.scenes);
    setDirty(false);
  }, [data.scenes]);

  const scene = s.scenes[sel] as Scene | undefined;
  const rScene = resolved?.resolved.scenes.find((x) => x.id === scene?.id);
  // land just after the incoming transition, where the scene is fully on screen
  const sceneFrame = rScene ? rScene.startFrame + (sel > 0 && rScene.transitionIn.kind !== "cut" ? Math.round(rScene.transitionIn.seconds * (resolved?.resolved.meta.fps ?? 30)) : 0) : 0;
  useEffect(() => {
    if (rScene) player.current?.seekTo(sceneFrame);
  }, [sceneFrame, sel]);

  const paragraph = data.script.paragraphs.find((x) => x.id === scene?.paragraphId);
  const words = rScene?.take?.words.map((w) => w.text) ?? (paragraph ? splitWords(paragraph.text) : []);

  const put = (next: Scenes) => {
    setS(next);
    setDirty(true);
  };
  const setScene = (patch: Partial<Scene>) => put({ scenes: s.scenes.map((x, i) => (i === sel ? { ...x, ...patch } : x)) });
  const setShot = (k: number, shot: Shot) => setScene({ shots: scene!.shots.map((x, i) => (i === k ? shot : x)) });
  const moveScene = (d: number) => {
    const sc = [...s.scenes];
    const [x] = sc.splice(sel, 1);
    sc.splice(sel + d, 0, x);
    put({ scenes: sc });
    setSel(sel + d);
  };
  const moveShot = (k: number, d: number) => {
    const sh = [...scene!.shots];
    const [x] = sh.splice(k, 1);
    sh.splice(k + d, 0, x);
    setScene({ shots: sh });
  };

  const addScene = () => {
    const id = uid("scene", s.scenes.map((x) => x.id));
    const used = new Set(s.scenes.map((x) => x.paragraphId));
    const free = data.script.paragraphs.find((x) => !used.has(x.id));
    put({
      scenes: [
        ...s.scenes,
        {
          id,
          title: "مشهد جديد",
          paragraphId: free?.id ?? null,
          intent: "",
          transitionIn: { kind: "dissolve", seconds: 1 },
          padBefore: 0.5,
          padAfter: 0.8,
          minSeconds: free ? undefined : 5,
          sfx: [],
          shots: [{ id: `${id}-title`, kind: "title", title: "عنوان", subtitle: "" }],
        },
      ],
    });
    setSel(s.scenes.length);
  };

  const newShot = async (kind: Shot["kind"]): Promise<Shot> => {
    const id = uid(kind, scene!.shots.map((x) => x.id));
    const img = data.images[0];
    switch (kind) {
      case "plate":
        return { id, kind, image: img?.file ?? "", depth: img?.depth ?? null, credit: img?.credit, camera: defaultCam(), parallax: 1, dust: 0.2, atWord: scene!.shots.length ? 0 : undefined };
      case "manuscript":
        return { id, kind, lines: ["نصٌّ على الصفحة"], highlights: [], paper: "parchment", reveal: "present", camera: { ...defaultCam(), from: { zoom: 1.06, x: 0.48, y: 0.46 }, to: { zoom: 1.12, x: 0.48, y: 0.45 } } };
      case "map": {
        const existing = s.scenes.flatMap((x) => x.shots).find((x) => x.kind === "map");
        const plate =
          existing && existing.kind === "map"
            ? { plate: existing.plate, plateSize: existing.plateSize, bounds: existing.bounds }
            : await api.get<{ plate: string; plateSize: { width: number; height: number }; bounds: { west: number; south: number; east: number; north: number } }>(fileUrl("_shared/maps/arabia-west.json"));
        const c = { lon: (plate.bounds.west + plate.bounds.east) / 2, lat: (plate.bounds.south + plate.bounds.north) / 2 };
        return { id, kind, ...plate, camera: { from: { ...c, zoom: 1 }, to: { ...c, zoom: 1.4 } }, places: [], routes: [], caption: "" };
      }
      case "isnad":
        return { id, kind, heading: "الإسناد", chain: [{ name: "الراوي" }], verdict: "" };
      case "title":
        return { id, kind, title: "عنوان", subtitle: "", background: null };
      default:
        // video clips are placed in scenes.json directly for now
        return { id, kind: "clip", src: "" };
    }
  };

  const save = async () => {
    try {
      await api.send("PUT", `${p(slug)}/scenes`, s);
      setMsg("حُفظ.");
      await reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const fps = resolved?.resolved.meta.fps ?? 30;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "250px 1fr 480px", gap: 16, alignItems: "start" }}>
      {/* scene order */}
      <div className="panel sticky">
        <div className="row">
          <h2 className="grow">المشاهد</h2>
          <button className="small" onClick={addScene}>
            مشهد
          </button>
        </div>
        <div className="spacer" />
        <div className="list">
          {s.scenes.map((x, i) => {
            const r = resolved?.resolved.scenes.find((y) => y.id === x.id);
            return (
              <div key={x.id} className={`item${i === sel ? " active" : ""}`} onClick={() => setSel(i)}>
                <span className="n">{i + 1}</span>
                <span className="grow">{x.title}</span>
                {r ? <span className="muted small ltr">{(r.durationInFrames / fps).toFixed(1)}s</span> : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* scene editor */}
      <div>
        <div className="panel">
          <div className="row">
            <h2 className="grow">{scene ? `المشهد ${sel + 1}` : "لا مشاهد"}</h2>
            {msg ? <span className="muted small">{msg}</span> : null}
            <button className="primary" disabled={!dirty} onClick={save}>
              حفظ المشاهد
            </button>
          </div>
          {scene ? (
            <>
              <div className="spacer" />
              <div className="fields">
                <Text label="العنوان" value={scene.title} onChange={(v) => setScene({ title: v })} />
                <label className="field">
                  فقرة التعليق
                  <select value={scene.paragraphId ?? ""} onChange={(e) => setScene({ paragraphId: e.target.value || null })}>
                    <option value="">— بلا تعليق —</option>
                    {data.script.paragraphs.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.id} · {x.text.slice(0, 40)}…
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  الانتقال إليه
                  <select value={scene.transitionIn.kind} onChange={(e) => setScene({ transitionIn: { ...scene.transitionIn, kind: e.target.value as TransitionKind } })}>
                    {TRANSITIONS.map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                <Num label="مدة الانتقال (ث)" value={scene.transitionIn.seconds} step={0.1} min={0} onChange={(v) => setScene({ transitionIn: { ...scene.transitionIn, seconds: v } })} />
                <Num label="صمت قبل (ث)" value={scene.padBefore} step={0.1} min={0} onChange={(v) => setScene({ padBefore: v })} />
                <Num label="صمت بعد (ث)" value={scene.padAfter} step={0.1} min={0} onChange={(v) => setScene({ padAfter: v })} />
                {!scene.paragraphId ? <Num label="المدة (ث)" value={scene.minSeconds ?? 5} step={0.5} min={1} onChange={(v) => setScene({ minSeconds: v })} /> : null}
              </div>
              <label className="field" style={{ marginTop: 10 }}>
                المقصد الإخراجي
                <textarea rows={2} value={scene.intent} onChange={(e) => setScene({ intent: e.target.value })} />
              </label>
              {paragraph ? <p className="prose" style={{ fontSize: 18, color: "var(--muted)" }}>{paragraph.text}</p> : null}
              <div className="row">
                <button className="small" disabled={sel === 0} onClick={() => moveScene(-1)}>
                  تقديم المشهد
                </button>
                <button className="small" disabled={sel === s.scenes.length - 1} onClick={() => moveScene(1)}>
                  تأخير المشهد
                </button>
                <button
                  className="small danger"
                  onClick={() => {
                    if (!confirm("حذف هذا المشهد؟")) return;
                    put({ scenes: s.scenes.filter((_, i) => i !== sel) });
                    setSel(Math.max(0, sel - 1));
                  }}
                >
                  حذف المشهد
                </button>
                <span className="grow" />
                <button disabled={dirty || busy("render")} title={dirty ? "احفظ أولًا" : ""} onClick={() => start(`${p(slug)}/render`, { quality: "1080p", scenes: [scene.id] })}>
                  إعادة إنتاج هذا المشهد
                </button>
              </div>
              {error ? <p className="error">{error}</p> : null}
            </>
          ) : null}
        </div>

        {scene ? (
          <>
            {scene.shots.map((shot, k) => (
              <div key={shot.id} className="shot" style={{ marginTop: 12 }}>
                <div className="shot-head">
                  <span className="kind">{KINDS.find(([x]) => x === shot.kind)?.[1]}</span>
                  <strong className="ltr">{shot.id}</strong>
                  {rScene ? <span className="muted small ltr">{timecode(rScene.startFrame + rScene.shotStarts[k], fps)}</span> : null}
                  <span className="grow" />
                  {k > 0 ? <AtWord label="تبدأ عند" words={words} value={shot.atWord} onChange={(v) => setShot(k, { ...shot, atWord: v })} /> : <span className="muted small">تبدأ مع المشهد</span>}
                  <button className="small ghost" disabled={k === 0} onClick={() => moveShot(k, -1)}>
                    ↑
                  </button>
                  <button className="small ghost" disabled={k === scene.shots.length - 1} onClick={() => moveShot(k, 1)}>
                    ↓
                  </button>
                  <button className="small ghost danger" onClick={() => setScene({ shots: scene.shots.filter((_, i) => i !== k) })}>
                    حذف
                  </button>
                </div>
                <ShotEditor shot={shot} words={words} onChange={(x) => setShot(k, x)} />
              </div>
            ))}
            <div className="row" style={{ marginTop: 12 }}>
              <span className="muted small">لقطة جديدة:</span>
              {KINDS.map(([k, l]) => (
                <button key={k} className="small" onClick={async () => setScene({ shots: [...scene.shots, await newShot(k)] })}>
                  {l}
                </button>
              ))}
            </div>

            <div className="panel" style={{ marginTop: 14 }}>
              <div className="row">
                <h2 className="grow">المؤثرات الصوتية في المشهد</h2>
                <button className="small" disabled={!data.sfx.length} onClick={() => setScene({ sfx: [...scene.sfx, { file: data.sfx[0], volume: 0.6, atWord: undefined, at: 0 }] })}>
                  إضافة مؤثر
                </button>
              </div>
              {!data.sfx.length ? <p className="muted small">ولّد المؤثرات أولًا من تبويب «الصوت».</p> : null}
              {scene.sfx.map((c, i) => (
                <div key={i} className="fields" style={{ marginTop: 8 }}>
                  <label className="field">
                    الملف
                    <select value={c.file} onChange={(e) => setScene({ sfx: scene.sfx.map((x, j) => (j === i ? { ...x, file: e.target.value } : x)) })}>
                      {data.sfx.map((f) => (
                        <option key={f} value={f}>
                          {f.split("/").pop()}
                        </option>
                      ))}
                    </select>
                  </label>
                  <AtWord words={words} value={c.atWord} onChange={(v) => setScene({ sfx: scene.sfx.map((x, j) => (j === i ? { ...x, atWord: v } : x)) })} />
                  {c.atWord === undefined ? <Num label="أو بعد (ث)" value={c.at ?? 0} step={0.1} min={0} onChange={(v) => setScene({ sfx: scene.sfx.map((x, j) => (j === i ? { ...x, at: v } : x)) })} /> : null}
                  <Num label="المستوى" value={c.volume} step={0.05} min={0} max={1.5} onChange={(v) => setScene({ sfx: scene.sfx.map((x, j) => (j === i ? { ...x, volume: v } : x)) })} />
                  <Num label="تلاشٍ (ث)" value={c.fadeSec ?? 0} step={0.1} min={0} onChange={(v) => setScene({ sfx: scene.sfx.map((x, j) => (j === i ? { ...x, fadeSec: v } : x)) })} />
                  <button className="small ghost danger" onClick={() => setScene({ sfx: scene.sfx.filter((_, j) => j !== i) })}>
                    حذف
                  </button>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </div>

      {/* preview */}
      <div className="sticky">
        {resolved ? <FilmPlayer ref={player} slug={slug} resolved={resolved.resolved} ambience={resolved.ambience} initialFrame={sceneFrame} /> : null}
        <p className="muted small">المعاينة تعرض آخر نسخة محفوظة{dirty ? " — لديك تعديلات غير محفوظة" : ""}.</p>
        {rScene?.take ? (
          <div className="panel">
            <h3>توقيت الكلمات {rScene.take.timing === "estimated" ? "(تقديري)" : "(مقيس من الصوت)"}</h3>
            <div className="words">
              {rScene.take.words.map((w, i) => (
                <span key={i} title={`${i} · ${w.start.toFixed(2)}s`} onClick={() => player.current?.seekTo(rScene.startFrame + rScene.voFrame + Math.round(w.start * fps))}>
                  {w.text}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

const ImagePick: React.FC<{ label: string; value: string | null | undefined; allowNone?: boolean; onPick: (a: { file: string; depth: string | null; credit: string } | null) => void }> = ({
  label,
  value,
  allowNone,
  onPick,
}) => {
  const { slug, data } = useProject();
  const a = data.images.find((x) => x.file === value);
  return (
    <div className="row">
      {a ? <img src={thumb(slug, a.id)} alt="" style={{ width: 120, aspectRatio: "16/10", objectFit: "cover", borderRadius: 4 }} /> : null}
      <label className="field">
        {label}
        <select
          value={a?.id ?? ""}
          onChange={(e) => {
            const x = data.images.find((y) => y.id === e.target.value);
            onPick(x ? { file: x.file, depth: x.depth ?? null, credit: x.credit } : null);
          }}
        >
          {allowNone || !a ? <option value="">— بلا صورة —</option> : null}
          {data.images.map((x) => (
            <option key={x.id} value={x.id}>
              {x.id} {x.origin === "generated" ? "(مولّدة)" : ""}
            </option>
          ))}
        </select>
      </label>
      {a && !a.depth ? <span className="warn small">بلا خريطة عمق: الحركة ستكون مسطّحة</span> : null}
    </div>
  );
};

const ShotEditor: React.FC<{ shot: Shot; words: string[]; onChange: (s: Shot) => void }> = ({ shot, words, onChange }) => {
  switch (shot.kind) {
    case "plate": {
      const g = shot.grade ?? { warmth: 0.6, contrast: 1.05, exposure: 1, saturation: 0.8 };
      return (
        <div className="col">
          <ImagePick label="الصورة" value={shot.image} onPick={(a) => a && onChange({ ...shot, image: a.file, depth: a.depth, credit: a.credit })} />
          <Camera cam={shot.camera} onChange={(c) => onChange({ ...shot, camera: c })} />
          <div className="fields">
            <Num label="عمق الحركة" value={shot.parallax} step={0.1} min={0} max={2} onChange={(v) => onChange({ ...shot, parallax: v })} />
            <Num label="غبار" value={shot.dust} step={0.05} min={0} max={1} onChange={(v) => onChange({ ...shot, dust: v })} />
            <Num label="دفء" value={g.warmth} step={0.05} onChange={(v) => onChange({ ...shot, grade: { ...g, warmth: v } })} />
            <Num label="تباين" value={g.contrast} step={0.01} onChange={(v) => onChange({ ...shot, grade: { ...g, contrast: v } })} />
            <Num label="إضاءة" value={g.exposure} step={0.01} onChange={(v) => onChange({ ...shot, grade: { ...g, exposure: v } })} />
            <Num label="تشبّع" value={g.saturation ?? 0.8} step={0.05} onChange={(v) => onChange({ ...shot, grade: { ...g, saturation: v } })} />
          </div>
          <div className="fields">
            <Text label="النص الظاهر (المصدر)" grow value={shot.credit} onChange={(v) => onChange({ ...shot, credit: v })} />
          </div>
        </div>
      );
    }
    case "manuscript":
      return (
        <div className="col">
          <label className="field">
            الأسطر (سطر في كل سطر)
            <textarea className="prose" rows={Math.max(2, shot.lines.length)} value={shot.lines.join("\n")} onChange={(e) => onChange({ ...shot, lines: e.target.value.split("\n") })} />
          </label>
          <div className="fields">
            <Text label="المصدر المكتوب أسفل الصفحة" grow value={shot.source} onChange={(v) => onChange({ ...shot, source: v })} />
            <label className="field">
              الورق
              <select value={shot.paper} onChange={(e) => onChange({ ...shot, paper: e.target.value as "parchment" | "paper" })}>
                <option value="parchment">رَقّ</option>
                <option value="paper">ورق</option>
              </select>
            </label>
            <label className="field">
              الظهور
              <select value={shot.reveal} onChange={(e) => onChange({ ...shot, reveal: e.target.value as "present" | "write" })}>
                <option value="present">صفحة مكتوبة</option>
                <option value="write">يُكتب أمامنا</option>
              </select>
            </label>
            {shot.reveal === "write" ? <Num label="مدة الكتابة (ث)" value={shot.writeSeconds ?? 6} step={0.5} min={1} onChange={(v) => onChange({ ...shot, writeSeconds: v })} /> : null}
          </div>
          <Camera cam={shot.camera} onChange={(c) => onChange({ ...shot, camera: c })} />
          <div className="sub">
            <div className="row">
              <h3 className="grow">كلمات تُبرز ويُكتب شرحها في الهامش</h3>
              <button className="small" onClick={() => onChange({ ...shot, highlights: [...shot.highlights, { word: "", gloss: "" }] })}>
                إضافة
              </button>
            </div>
            {shot.highlights.map((h, i) => (
              <div key={i} className="fields">
                <Text label="الكلمة كما في السطر" value={h.word} onChange={(v) => onChange({ ...shot, highlights: shot.highlights.map((x, j) => (j === i ? { ...x, word: v } : x)) })} />
                <Text label="الشرح" grow value={h.gloss} onChange={(v) => onChange({ ...shot, highlights: shot.highlights.map((x, j) => (j === i ? { ...x, gloss: v } : x)) })} />
                <AtWord words={words} value={h.atWord} onChange={(v) => onChange({ ...shot, highlights: shot.highlights.map((x, j) => (j === i ? { ...x, atWord: v } : x)) })} />
                <button className="small ghost danger" onClick={() => onChange({ ...shot, highlights: shot.highlights.filter((_, j) => j !== i) })}>
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>
      );
    case "map":
      return (
        <div className="col">
          <div className="fields">
            <Text label="ملاحظة الخريطة (أمانة الدلالة)" grow value={shot.caption} onChange={(v) => onChange({ ...shot, caption: v })} />
          </div>
          <div className="fields">
            <span className="muted small">الكاميرا: من</span>
            <Num label="خط الطول" value={shot.camera.from.lon} step={0.1} onChange={(v) => onChange({ ...shot, camera: { ...shot.camera, from: { ...shot.camera.from, lon: v } } })} />
            <Num label="خط العرض" value={shot.camera.from.lat} step={0.1} onChange={(v) => onChange({ ...shot, camera: { ...shot.camera, from: { ...shot.camera.from, lat: v } } })} />
            <Num label="تكبير" value={shot.camera.from.zoom} step={0.1} min={0.5} onChange={(v) => onChange({ ...shot, camera: { ...shot.camera, from: { ...shot.camera.from, zoom: v } } })} />
            <span className="muted small">إلى</span>
            <Num label="خط الطول" value={shot.camera.to.lon} step={0.1} onChange={(v) => onChange({ ...shot, camera: { ...shot.camera, to: { ...shot.camera.to, lon: v } } })} />
            <Num label="خط العرض" value={shot.camera.to.lat} step={0.1} onChange={(v) => onChange({ ...shot, camera: { ...shot.camera, to: { ...shot.camera.to, lat: v } } })} />
            <Num label="تكبير" value={shot.camera.to.zoom} step={0.1} min={0.5} onChange={(v) => onChange({ ...shot, camera: { ...shot.camera, to: { ...shot.camera.to, zoom: v } } })} />
          </div>
          <div className="sub">
            <div className="row">
              <h3 className="grow">المواضع</h3>
              <button className="small" onClick={() => onChange({ ...shot, places: [...shot.places, { name: "", lon: shot.camera.to.lon, lat: shot.camera.to.lat }] })}>
                إضافة
              </button>
            </div>
            {shot.places.map((pl, i) => {
              const set = (patch: Partial<typeof pl>) => onChange({ ...shot, places: shot.places.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
              return (
                <div key={i} className="fields">
                  <Text label="الاسم" value={pl.name} onChange={(v) => set({ name: v })} />
                  <Num label="خط الطول" value={pl.lon} step={0.01} onChange={(v) => set({ lon: v })} />
                  <Num label="خط العرض" value={pl.lat} step={0.01} onChange={(v) => set({ lat: v })} />
                  <AtWord words={words} value={pl.atWord} onChange={(v) => set({ atWord: v })} />
                  <label className="row small">
                    <input type="checkbox" checked={Boolean(pl.emphasis)} onChange={(e) => set({ emphasis: e.target.checked })} /> إبراز
                  </label>
                  <button className="small ghost danger" onClick={() => onChange({ ...shot, places: shot.places.filter((_, j) => j !== i) })}>
                    ×
                  </button>
                </div>
              );
            })}
          </div>
          <div className="sub">
            <div className="row">
              <h3 className="grow">المسارات (تخطيطية)</h3>
              <button className="small" onClick={() => onChange({ ...shot, routes: [...shot.routes, { coords: [], style: "main" }] })}>
                إضافة
              </button>
            </div>
            {shot.routes.map((r, i) => {
              const set = (patch: Partial<typeof r>) => onChange({ ...shot, routes: shot.routes.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
              return (
                <div key={i} className="fields">
                  <label className="field grow">
                    النقاط (طول,عرض ؛ …)
                    <input
                      className="ltr"
                      defaultValue={r.coords.map((c) => c.join(",")).join("; ")}
                      onBlur={(e) =>
                        set({
                          coords: e.target.value
                            .split(";")
                            .map((q) => q.split(",").map((n) => Number(n.trim())) as [number, number])
                            .filter((c) => c.length === 2 && c.every(Number.isFinite)),
                        })
                      }
                    />
                  </label>
                  <label className="field">
                    النمط
                    <select value={r.style} onChange={(e) => set({ style: e.target.value as "main" | "faint" })}>
                      <option value="main">رئيسي</option>
                      <option value="faint">خافت</option>
                    </select>
                  </label>
                  <AtWord words={words} value={r.atWord} onChange={(v) => set({ atWord: v })} />
                  <button className="small ghost danger" onClick={() => onChange({ ...shot, routes: shot.routes.filter((_, j) => j !== i) })}>
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      );
    case "isnad":
      return (
        <div className="col">
          <div className="fields">
            <Text label="العنوان" grow value={shot.heading} onChange={(v) => onChange({ ...shot, heading: v })} />
          </div>
          <div className="fields">
            <Text label="الحكم (بأقوال الأئمة)" grow value={shot.verdict} onChange={(v) => onChange({ ...shot, verdict: v })} />
            <AtWord label="يظهر الحكم عند" words={words} value={shot.verdictAtWord} onChange={(v) => onChange({ ...shot, verdictAtWord: v })} />
          </div>
          <div className="sub">
            <div className="row">
              <h3 className="grow">الرواة من الأعلى إلى الصحابي</h3>
              <button className="small" onClick={() => onChange({ ...shot, chain: [...shot.chain, { name: "" }] })}>
                إضافة راوٍ
              </button>
            </div>
            {shot.chain.map((n, i) => {
              const set = (patch: Partial<typeof n>) => onChange({ ...shot, chain: shot.chain.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
              return (
                <div key={i} className="fields">
                  <Text label="الاسم" value={n.name} onChange={(v) => set({ name: v })} />
                  <Text label="قول النقاد فيه (مع القائل)" grow value={n.note} onChange={(v) => set({ note: v })} />
                  <label className="row small">
                    <input type="checkbox" checked={Boolean(n.weak)} onChange={(e) => set({ weak: e.target.checked })} /> موضع ضعف
                  </label>
                  {n.weak ? <AtWord label="يُعلَّم عند" words={words} value={n.atWord} onChange={(v) => set({ atWord: v })} /> : null}
                  <button className="small ghost danger" onClick={() => onChange({ ...shot, chain: shot.chain.filter((_, j) => j !== i) })}>
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      );
    case "title":
      return (
        <div className="col">
          <div className="fields">
            <Text label="العنوان" grow value={shot.title} onChange={(v) => onChange({ ...shot, title: v })} />
            <Text label="العنوان الفرعي" grow value={shot.subtitle} onChange={(v) => onChange({ ...shot, subtitle: v })} />
          </div>
          <ImagePick
            label="الخلفية"
            allowNone
            value={shot.background}
            onPick={(a) => onChange({ ...shot, background: a?.file ?? null, depth: a?.depth ?? null, camera: a ? (shot.camera ?? defaultCam()) : undefined })}
          />
          {shot.background && shot.camera ? <Camera cam={shot.camera} onChange={(c) => onChange({ ...shot, camera: c })} /> : null}
        </div>
      );
  }
};
