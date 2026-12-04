import { Ban, CalendarDays, Clock3, Hourglass, ScrollText, ShieldAlert, Sunrise, UserRound } from 'lucide-react'
import { npcAutonomyLodLabel, npcAutonomyOutcomeLabel, npcAutonomyReasonLabel, provisionalNpcAutonomyConfig, type NpcAutonomyLod, type NpcWorldTick } from '../game/npc-autonomy'
import { readSimLod } from '../game/term-namespace'

const outcomeCopy = {
  accepted: { label: npcAutonomyOutcomeLabel.accepted, icon: UserRound },
  deferred: { label: npcAutonomyOutcomeLabel.deferred, icon: Hourglass },
  refused: { label: npcAutonomyOutcomeLabel.refused, icon: Ban },
  quiet: { label: npcAutonomyOutcomeLabel.quiet, icon: Sunrise },
} as const

function TickRecord({ tick, compact = false }: { tick: NpcWorldTick, compact?: boolean }) {
  const outcome = outcomeCopy[tick.outcome]
  const Icon = outcome.icon
  return (
    <article className={`npc-autonomy-tick${compact ? ' is-compact' : ''}`} data-outcome={tick.outcome}>
      <header><span><Icon size={14} />{outcome.label}</span><b title={`旧称 ${tick.lod}（C-R9 只读映射）`}>{npcAutonomyLodLabel(tick.lod)} · 世界第 {tick.day} 日 · {tick.period}</b></header>
      <h4>{tick.intention ? `${tick.intention.actorName} · ${tick.schedule?.action}` : '没有新的 NPC 行动'}</h4>
      {tick.intention && <p className="npc-autonomy-actor">{tick.intention.actorRole} · {tick.schedule?.place}</p>}
      <dl>
        {tick.intention && <div><dt>动机</dt><dd>{tick.intention.motive}</dd></div>}
        <div><dt>成本</dt><dd>NPC {tick.cost.actorPeriods} 时段 · 玩家 {tick.cost.playerPeriods} 时段</dd></div>
        {tick.intention && <div><dt>风险</dt><dd>{tick.intention.risk}</dd></div>}
        {tick.reason && <div><dt>{tick.outcome === 'refused' ? '拒绝理由' : '延迟原因'}</dt><dd data-reason-code={tick.reason}>{npcAutonomyReasonLabel(tick.reason)}</dd></div>}
        <div><dt>结果</dt><dd>{tick.result}</dd></div>
      </dl>
    </article>
  )
}

function NextSchedulePreview({ tick }: { tick: NpcWorldTick }) {
  const scheduleStatus = tick.reason
    ? npcAutonomyReasonLabel(tick.reason)
    : '纳入下一次跨日模拟；是否行动、拒绝或平静，以实际入卷为准。'
  return (
    <section className="npc-autonomy-next-preview" data-lod={tick.lod} data-day={tick.day} aria-label={`世界第 ${tick.day} 日 NPC 日程预览`}>
      <header><span><CalendarDays size={13} />次日日程 · 第 {tick.day} 日 {tick.period}</span><b>只读 · 未入卷</b></header>
      {tick.intention && tick.schedule ? (
        <>
          <h4>{tick.intention.actorName} · {tick.schedule.action}</h4>
          <p className="npc-autonomy-actor">{tick.intention.actorRole} · {tick.schedule.place}</p>
          <dl>
            <div><dt>动机</dt><dd>{tick.intention.motive}</dd></div>
            <div><dt>风险</dt><dd>{tick.intention.risk}</dd></div>
            <div><dt>事前条件</dt><dd data-reason-code={tick.reason ?? ''}>{scheduleStatus}</dd></div>
          </dl>
        </>
      ) : <p className="npc-autonomy-next-empty">次日没有可展开的人物日程；世界仍会按既有规则推进。</p>}
      <footer><ShieldAlert size={12} />只读预排 · 不预告成败 · 切换粒度不写入账本</footer>
    </section>
  )
}

export function NpcAutonomyDay({ tick }: { tick: NpcWorldTick }) {
  return <div className="npc-autonomy-day" data-day={tick.day} data-lod={tick.lod} data-sim-lod={readSimLod(tick.lod)?.id ?? ''} data-outcome={tick.outcome}><TickRecord tick={tick} compact /></div>
}

export function NpcAutonomyPaper({ ticks, nextLod, nextTick, onNextLodChange }: { ticks: readonly NpcWorldTick[], nextLod: NpcAutonomyLod, nextTick: NpcWorldTick | null, onNextLodChange: (lod: NpcAutonomyLod) => void }) {
  const latest = ticks.at(-1) ?? null
  return (
    <section className="npc-autonomy-paper" aria-label="NPC 自主最小调度" aria-live="polite">
      <header><span><ScrollText size={15} />世界自主</span><b>{latest ? `当前粒度 ${npcAutonomyLodLabel(latest.lod)}` : '尚未跨日'}</b></header>
      <div className="npc-autonomy-lead"><h3>你不点，日子也走。</h3><p>{provisionalNpcAutonomyConfig.notice}</p></div>
      {/* 第 11 日不再跨日；正常日即使次日无可展开人物，也仍有只读 tick 计划。 */}
      <fieldset className="npc-autonomy-lod-picker" disabled={nextTick === null} data-next-day={nextTick ? 'available' : 'closed'}>
        <legend>{nextTick ? '次日模拟粒度' : '次日模拟粒度 · 已停用'}</legend>
        <div role="group" aria-label="次日 NPC 模拟粒度">
          {(['L0', 'L1'] as const).map(lod => (
            <button key={lod} type="button" data-lod={lod} aria-pressed={nextLod === lod} onClick={() => onNextLodChange(lod)}>
              <b>{lod === 'L0' ? '近场' : '关系圈'}</b>
              <small>{lod === 'L0' ? 'SIM-LOD-0 · 关系圈日程留存' : 'SIM-LOD-1 · 续演人物日程'}</small>
            </button>
          ))}
        </div>
        <p>{nextTick
          ? '只作用于下一次成功跨日，随后回到关系圈；拒绝时保留本次选择，换卷或重开不串用。不追补过去，也不改写已入卷事实。'
          : '已无下一次跨日，不再预排或消费粒度选择；已发生的 NPC tick 仍可在下方回放。'}</p>
      </fieldset>
      {nextTick && <NextSchedulePreview key={`${nextTick.day}-${nextTick.lod}`} tick={nextTick} />}
      {latest ? <TickRecord tick={latest} /> : (
        <div className="npc-autonomy-empty"><Clock3 size={18} /><p>尚未跨日。推进到次日后，NPC 会按自己的日程留下动机、成本、风险与结果。</p></div>
      )}
      {ticks.length > 0 && (
        <details className="npc-autonomy-history">
          <summary>回放 {ticks.length} 次世界 tick</summary>
          <ol>{ticks.map(tick => <li key={tick.id}><span>第 {tick.day} 日</span><div><b>{tick.intention ? `${tick.intention.actorName} · ${tick.schedule?.action}` : '平静时段'}</b><p>{tick.result}</p></div><small>{outcomeCopy[tick.outcome].label}</small></li>)}</ol>
        </details>
      )}
      <footer><ShieldAlert size={13} />tick 只读 · 粒度用于下次跨日 · 降级不丢日程</footer>
    </section>
  )
}
