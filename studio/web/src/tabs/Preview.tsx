import { useEffect, useRef } from "react";
import type { PlayerRef } from "@remotion/player";
import { p, useLoad } from "../api";
import { FilmPlayer, timecode } from "../FilmPlayer";
import { useProject, useStart } from "../ProjectView";

type RenderFile = {
  quality: string;
  url: string;
  bytes: number;
  at: string;
  log: { chunks: { index: number; reused: boolean; frames: [number, number] }[] } | null;
};

export const PreviewTab: React.FC = () => {
  const { slug, data, resolved, busy } = useProject();
  const { start, error } = useStart();
  const renders = useLoad<RenderFile[]>(`${p(slug)}/renders`);
  const player = useRef<PlayerRef>(null);
  const rendering = busy("render");
  const wasRendering = useRef(rendering);
  useEffect(() => {
    if (wasRendering.current && !rendering) void renders.reload();
    wasRendering.current = rendering;
  }, [rendering, renders.reload]);

  if (!resolved) return <p className="muted">…</p>;
  const rp = resolved.resolved;
  const estimated = rp.scenes.filter((s) => s.take?.timing === "estimated");
  const fps = rp.meta.fps;

  return (
    <div className="split-wide">
      <div>
        <FilmPlayer ref={player} slug={slug} resolved={rp} ambience={resolved.ambience} />
        <div className="spacer" />
        <div className="panel">
          <div className="row">
            <h2 className="grow">المشاهد</h2>
            <span className="muted ltr">{timecode(rp.durationInFrames, fps)}</span>
          </div>
          <div className="list">
            {rp.scenes.map((s, i) => (
              <div key={s.id} className="item" onClick={() => player.current?.seekTo(s.startFrame)}>
                <span className="n">{i + 1}</span>
                <span className="grow">{s.title}</span>
                {s.take?.timing === "estimated" ? <span className="warn small">توقيت تقديري</span> : null}
                <span className="muted small ltr">
                  {timecode(s.startFrame, fps)} · {(s.durationInFrames / fps).toFixed(1)}s
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="sticky">
        <div className="panel">
          <h2>التصدير</h2>
          <p className="muted small">
            يُصدَّر الفيلم مقاطعَ عند حدود المشاهد؛ ما لم يتغير يُعاد استخدامه، فتعديل مشهد واحد لا يعيد إنتاج الفيلم كله. ‏4K يستغرق نحو أربعة
            أضعاف وقت 1080p على هذا الجهاز.
          </p>
          {estimated.length ? (
            <p className="notice">
              {estimated.length} من المشاهد بتوقيت تقديري لأن تعليقها لم يُولَّد بعد. يمكن التصدير للمراجعة، لكن الإيقاع النهائي يتبع الصوت الحقيقي.
            </p>
          ) : null}
          {!data.meta.ambience.enabled && !data.meta.music.enabled && !rp.scenes.some((s) => s.take?.file) ? (
            <p className="notice">لا صوت في الفيلم حاليًا (لا تعليق ولا جو صوتي ولا موسيقى).</p>
          ) : null}
          <div className="row">
            <button className="primary" disabled={rendering} onClick={() => start(`${p(slug)}/render`, { quality: "1080p" })}>
              تصدير MP4 ‏1080p
            </button>
            <button disabled={rendering} onClick={() => start(`${p(slug)}/render`, { quality: "2160p" })}>
              تصدير 4K
            </button>
          </div>
          {rendering ? <p className="muted small">جارٍ التصدير — التقدم في الركن.</p> : null}
          {error ? <p className="error">{error}</p> : null}
        </div>

        <div className="panel">
          <h2>الملفات المصدَّرة</h2>
          {renders.data && !renders.data.length ? <p className="muted">لم يُصدَّر شيء بعد.</p> : null}
          {renders.data?.map((r) => (
            <div key={r.quality} className="col" style={{ marginTop: 10 }}>
              <div className="row">
                <strong className="ltr">{r.quality === "2160p" ? "4K (3840×2160)" : "1080p"}</strong>
                <span className="muted small">{(r.bytes / 1e6).toFixed(1)} MB</span>
                <span className="muted small">{new Date(r.at).toLocaleString("ar")}</span>
                <span className="grow" />
                <a href={r.url} download>
                  تنزيل
                </a>
              </div>
              <video src={r.url} controls preload="metadata" style={{ width: "100%", borderRadius: 6, background: "#000" }} />
              {r.log ? (
                <span className="muted small">
                  آخر تصدير: {r.log.chunks.filter((c) => !c.reused).length} مقطع أُنتج، {r.log.chunks.filter((c) => c.reused).length} أُعيد استخدامه.
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
