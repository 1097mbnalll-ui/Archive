import { useEffect, useState } from "react";
import { api, fileUrl, p, type ProjectMeta } from "../api";
import { useProject, useStart } from "../ProjectView";

type Voice = { id: string; name: string; labels: Record<string, string>; preview: string | null };

// Narrator, ambience, music and effects. Music is optional and off by default.
export const SoundTab: React.FC = () => {
  const { slug, data, reload, services, busy } = useProject();
  const { start, error } = useStart();
  const [meta, setMeta] = useState<ProjectMeta>(data.meta);
  const [dirty, setDirty] = useState(false);
  const [voices, setVoices] = useState<Voice[] | null>(null);
  const [voiceErr, setVoiceErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [fx, setFx] = useState({ name: "", prompt: "", seconds: 4 });
  const el = services?.elevenlabs;

  useEffect(() => {
    setMeta(data.meta);
    setDirty(false);
  }, [data.meta]);
  useEffect(() => {
    if (!el?.ok) return;
    api
      .get<Voice[]>("/api/voices")
      .then(setVoices)
      .catch((e) => setVoiceErr((e as Error).message));
  }, [el?.ok]);

  const set = (patch: Partial<ProjectMeta>) => {
    setMeta({ ...meta, ...patch });
    setDirty(true);
  };
  const setVoice = (patch: Partial<ProjectMeta["voice"]>) => set({ voice: { ...meta.voice, ...patch } });
  const save = async () => {
    try {
      await api.send("PUT", `${p(slug)}/meta`, { voice: meta.voice, ambience: meta.ambience, music: meta.music });
      setMsg("حُفظ.");
      await reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const slider = (label: string, value: number, min: number, max: number, step: number, on: (v: number) => void, hint?: string) => (
    <label className="field" style={{ width: 200 }}>
      <span>
        {label} <span className="ltr">{value.toFixed(2)}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => on(Number(e.target.value))} />
      {hint ? <span className="small">{hint}</span> : null}
    </label>
  );

  const current = voices?.find((v) => v.id === meta.voice.voiceId);

  return (
    <>
      <div className="panel">
        <div className="row">
          <h2 className="grow">إعدادات الصوت</h2>
          {msg ? <span className="muted small">{msg}</span> : null}
          <button className="primary" disabled={!dirty} onClick={save}>
            حفظ
          </button>
        </div>
      </div>

      <div className="panel">
        <h2>الراوي (ElevenLabs)</h2>
        {el && !el.ok ? (
          <p className="notice bad">
            ElevenLabs: {el.message}. أضف مفتاحك في إعدادات البيئة (Network secrets) للمضيف api.elevenlabs.io بالترويسة xi-api-key، أو
            عرّف ELEVENLABS_API_KEY عند التشغيل المحلي.
          </p>
        ) : null}
        {voiceErr ? <p className="error">{voiceErr}</p> : null}
        <div className="fields">
          <label className="field grow">
            الصوت
            {voices ? (
              <select value={meta.voice.voiceId} onChange={(e) => setVoice({ voiceId: e.target.value })}>
                <option value="">— اختر —</option>
                {voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} {Object.values(v.labels).filter(Boolean).join(" · ")}
                  </option>
                ))}
              </select>
            ) : (
              <input className="ltr" value={meta.voice.voiceId} onChange={(e) => setVoice({ voiceId: e.target.value })} placeholder="voice id" />
            )}
          </label>
          <label className="field">
            النموذج
            <select value={meta.voice.modelId} onChange={(e) => setVoice({ modelId: e.target.value })}>
              <option value="eleven_multilingual_v2">eleven_multilingual_v2 (الأثبت للعربية)</option>
              <option value="eleven_v3">eleven_v3</option>
              <option value="eleven_turbo_v2_5">eleven_turbo_v2_5 (أسرع وأرخص)</option>
            </select>
          </label>
          {current?.preview ? <audio controls preload="none" src={current.preview} style={{ height: 32 }} /> : null}
        </div>
        <div className="fields" style={{ marginTop: 12 }}>
          {slider("الثبات", meta.voice.stability, 0, 1, 0.05, (v) => setVoice({ stability: v }), "أعلى = أهدأ وأقل تلوينًا")}
          {slider("المطابقة", meta.voice.similarity, 0, 1, 0.05, (v) => setVoice({ similarity: v }))}
          {slider("الأسلوب", meta.voice.style, 0, 1, 0.05, (v) => setVoice({ style: v }), "يُستحسن أن يبقى منخفضًا للوثائقي")}
          {slider("السرعة", meta.voice.speed, 0.7, 1.2, 0.01, (v) => setVoice({ speed: v }))}
        </div>
        <p className="muted small">تغيير الصوت أو إعداداته يجعل التعليق الحالي «قديمًا»، فيُعاد توليده من تبويب «النص».</p>
      </div>

      <div className="panel">
        <h2>الجو الصوتي</h2>
        <div className="fields">
          <label className="row">
            <input type="checkbox" checked={meta.ambience.enabled} onChange={(e) => set({ ambience: { ...meta.ambience, enabled: e.target.checked } })} /> رياح الخلفية
          </label>
          {slider("المستوى", meta.ambience.volume, 0, 1, 0.05, (v) => set({ ambience: { ...meta.ambience, volume: v } }))}
          {data.ambience ? <audio controls preload="none" src={fileUrl(data.ambience)} style={{ height: 32 }} /> : <span className="warn small">لم تُولَّد بعد</span>}
          <button disabled={busy("sound")} onClick={() => start(`${p(slug)}/ambience/wind`)}>
            {data.ambience ? "أعد توليد الرياح بطول الفيلم" : "ولّد الرياح"}
          </button>
        </div>
        <p className="muted small">تُركَّب الرياح برمجيًا (ضوضاء مرشّحة بهبّات بطيئة) بلا تكلفة، وتنخفض تلقائيًا تحت صوت الراوي في المزج النهائي.</p>
      </div>

      <div className="panel">
        <h2>الموسيقى (اختيارية)</h2>
        <div className="fields">
          <label className="row">
            <input type="checkbox" checked={meta.music.enabled} disabled={!meta.music.file} onChange={(e) => set({ music: { ...meta.music, enabled: e.target.checked } })} /> تفعيل
          </label>
          {slider("المستوى", meta.music.volume, 0, 1, 0.05, (v) => set({ music: { ...meta.music, volume: v } }))}
          {meta.music.file ? <audio controls preload="none" src={fileUrl(meta.music.file)} style={{ height: 32 }} /> : <span className="muted small">لا ملف</span>}
          <label className="field">
            رفع ملف موسيقى
            <input
              type="file"
              accept="audio/*"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const fd = new FormData();
                fd.append("music", f);
                try {
                  await api.form(`${p(slug)}/music`, fd);
                  await reload();
                } catch (err) {
                  setMsg((err as Error).message);
                }
              }}
            />
          </label>
        </div>
        <p className="muted small">استخدم موسيقى تملك حق استعمالها. عند الإيقاف لا تدخل في المعاينة ولا في التصدير.</p>
      </div>

      <div className="panel">
        <h2>المؤثرات الصوتية (ElevenLabs)</h2>
        <div className="fields">
          <label className="field">
            الاسم
            <input className="ltr" value={fx.name} onChange={(e) => setFx({ ...fx, name: e.target.value })} placeholder="paper-turn" />
          </label>
          <label className="field grow">
            الوصف (بالإنجليزية)
            <input className="ltr" value={fx.prompt} onChange={(e) => setFx({ ...fx, prompt: e.target.value })} placeholder="old parchment page turning, close, quiet room" />
          </label>
          <label className="field">
            الثواني
            <input type="number" min={0.5} max={22} step={0.5} value={fx.seconds} onChange={(e) => setFx({ ...fx, seconds: Number(e.target.value) })} />
          </label>
          <button disabled={!el?.ok || !fx.name || !fx.prompt || busy("sound")} onClick={() => start(`${p(slug)}/sfx`, fx)}>
            توليد
          </button>
        </div>
        {error ? <p className="error">{error}</p> : null}
        <div className="col" style={{ marginTop: 10 }}>
          {data.sfx.map((f) => (
            <div key={f} className="row">
              <span className="ltr grow">{f.split("/").pop()}</span>
              <audio controls preload="none" src={fileUrl(f)} style={{ height: 32 }} />
            </div>
          ))}
          {!data.sfx.length ? <span className="muted small">لا مؤثرات بعد. تُربط المؤثرات بكلمات التعليق من تبويب «المشاهد».</span> : null}
        </div>
      </div>
    </>
  );
};
