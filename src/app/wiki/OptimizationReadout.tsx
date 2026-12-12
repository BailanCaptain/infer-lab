import { OFFLOAD_LESSON, offloadStageDetail, offloadState } from "./scene-optimization";

export function OffloadReadout({ progress, onSeek }: { progress: number; onSeek: (p: number) => void }) {
  const lesson = OFFLOAD_LESSON,
    offload = offloadState(progress);
  return (
    <aside
      className="wiki-inference-readout wiki-optimization-readout"
      aria-label={`${lesson.label} 当前讲解`}
      style={{ fontVariantNumeric: "tabular-nums" }}
    >
      <nav className="wiki-inference-chapters" aria-label={`${lesson.label} 图解阶段`}>
        {lesson.stages.map((name, i) => (
          <button
            type="button"
            key={name}
            aria-pressed={i === offload.phase}
            onClick={() => onSeek((i + 0.001) / lesson.stages.length)}
          >
            <span>{String(i + 1).padStart(2, "0")}</span>
            {name}
          </button>
        ))}
      </nav>
      <div className="wiki-inference-current">
        <span className="wiki-inference-eyebrow">
          {lesson.label} · {offload.phase + 1} / {lesson.stages.length}
        </span>
        <h4>{lesson.stages[offload.phase]}</h4>
        <p>{offloadStageDetail(progress)}</p>
      </div>
      <div className="wiki-inference-ledger">
        <strong>“有数”与“可以恢复”分开看</strong>
        <dl>
          <div>
            <dt>原显存页 2、7</dt>
            <dd>
              {offload.reclaimed
                ? "已归还并被 C 覆盖"
                : offload.released
                  ? "A 已归还 · C 正在覆盖"
                  : offload.phase === 3
                    ? "A 正在归还引用"
                    : "A 仍持有"}
            </dd>
          </div>
          <div>
            <dt>主机副本</dt>
            <dd>
              {offload.hostReady ? "完整段已就绪" : `${offload.saved.filter(Boolean).length} / 2 页到达`}
            </dd>
          </div>
          <div>
            <dt>B 的新页</dt>
            <dd>
              {offload.allocated ? "页 9、10 已分配" : offload.phase === 4 ? "正在申请 9、10…" : "尚未分配"}
            </dd>
          </div>
          <div>
            <dt>B 收到的内容</dt>
            <dd>{offload.loaded.filter(Boolean).length} / 2 页</dd>
          </div>
          <div>
            <dt>B 能否继续前向</dt>
            <dd>{offload.ready ? "完成通知已到达" : "等待加载完成"}</dd>
          </div>
        </dl>
        <p className="wiki-inference-outcome">主机副本和显存页分别管理。回收其中一份，不等于删除另一份。</p>
      </div>
    </aside>
  );
}
