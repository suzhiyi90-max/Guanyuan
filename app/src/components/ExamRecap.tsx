import { useEffect, useRef } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, BookOpen, Check, Clock3, Mail, Network, Printer, ScrollText } from 'lucide-react'
import { examEventDetail, examEventLabel, provisionalExamConfig, type ExamEvent, type ExamState } from '../game/imperial-exam-preview'
import { printSurface } from '../printSurface'
import { ScenePlate } from './ScenePlate'

const letterStatusCopy = { none: '尚未寄信', sent: '书信在途', received: '已送达 · 未拆读', read: '已拆读 · 待回信', replied: '回信已寄出' } as const

export function ExamRecap({ state, events, onClose, onOpenEvent }: { state: ExamState; events: readonly ExamEvent[]; onClose: () => void; onOpenEvent?: (seq: number) => void }) {
  const reduceMotion = useReducedMotion()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const branch = state.branch ? provisionalExamConfig.branches[state.branch] : null
  const waiting = state.waitingSchedule ? provisionalExamConfig.waitingSchedules.options[state.waitingSchedule] : null
  const relation = state.relations[0]
  const planTitle = state.branch === 'other'
    ? state.livelihood.plan ? provisionalExamConfig.branches.other.livelihood.options[state.livelihood.plan].title : null
    : state.branchPlan.plan
      ? state.branchPlan.branch === 'passed'
        ? provisionalExamConfig.branches.passed.nextPlan.options[state.branchPlan.plan as keyof typeof provisionalExamConfig.branches.passed.nextPlan.options]?.title
        : provisionalExamConfig.branches.retry.nextPlan.options[state.branchPlan.plan as keyof typeof provisionalExamConfig.branches.retry.nextPlan.options]?.title
      : null
  const planStatus = state.branch === 'other'
    ? state.livelihood.status === 'prepared' ? '准备已入卷' : state.livelihood.status === 'planned' ? '计划已定' : '尚未定计'
    : state.branchPlan.status === 'prepared' ? '准备已入卷' : state.branchPlan.status === 'planned' ? '计划已定' : '尚未定计'
  const planOutcome = state.branch === 'other' ? state.livelihood.outcome : state.branchPlan.outcome

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
    headingRef.current?.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' })
  }, [reduceMotion])

  const groups = [
    {
      id: 'origin',
      index: '01',
      title: '从空白到放榜',
      note: '生活准备、报名、考试与候榜日程，只记录已经发生的事件。',
      events: events.filter(event => ['preview.started', 'life.prepared', 'registration.submitted', 'exam.sat', 'waiting.day.spent'].includes(event.kind)),
      empty: '旧档未记录完整候榜链；本纸不补写缺失事件。',
    },
    {
      id: 'branch',
      index: '02',
      title: '放榜与关系',
      note: '分支确认才形成关系；后续行动只留下实际后果。',
      events: events.filter(event => event.kind === 'branch.confirmed' || event.kind === 'followup.completed'),
      empty: '尚未形成可回看的分支关系。',
    },
    {
      id: 'after',
      index: '03',
      title: '考后往来',
      note: '关系回话、世界推进与书信分事件留痕；未拆读内容不进入本纸。',
      events: events.filter(event => event.payload.phase === 'aftermath' || event.kind.startsWith('letter.')),
      empty: '尚无考后往来。',
    },
    {
      id: 'next',
      index: '04',
      title: '下一轮安排',
      note: '候补、再试或生计计划只汇总已经定下并准备完成的方向；封卷、次日与第一份成果也留在这里。',
      events: events.filter(event => event.kind.startsWith('livelihood.') || event.kind.startsWith('branchplan.') || event.kind.startsWith('chapter.')),
      empty: '尚未定下下一轮计划。',
    },
  ]

  return (
    <motion.section className="exam-recap" role="region" aria-labelledby="exam-recap-title" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }} initial={{ opacity: 0, x: reduceMotion ? 0 : 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: reduceMotion ? 0 : -10 }} transition={{ duration: reduceMotion ? 0 : .2 }}>
      <header className="exam-recap-head">
        <div className="exam-recap-art"><ScenePlate id="prologue-night" className="exam-recap-art-image" /><div className="exam-recap-art-shade" /><span>留白县名 · 未定科次</span></div>
        <div className="exam-recap-heading">
          <button type="button" className="text-link exam-recap-back" onClick={onClose}><ArrowLeft size={13} />返回结算页</button>
          <span className="eyebrow">P7a / 第一阶段人生复盘 · 只读投影</span>
          <h2 ref={headingRef} id="exam-recap-title" tabIndex={-1}>把这一阶段，收进一张纸。</h2>
          <p>{provisionalExamConfig.notice} 本纸不写入事件、不推进世界日，也不补写未发生的任命、收入或考试结果。</p>
          <button type="button" className="outline-button exam-recap-print" onClick={() => printSurface('exam-recap')}><Printer size={15} />打印复盘纸</button>
        </div>
      </header>

      <div className="exam-recap-meta">
        <article><Clock3 size={16} /><span>世界日</span><b>第 {state.worldDay} 日</b></article>
        <article><ScrollText size={16} /><span>人生分支</span><b>{branch?.title ?? '尚未确定'}</b></article>
        <article><Network size={16} /><span>形成关系</span><b>{relation ? `${relation.kind} · ${relation.label}` : '尚无'}</b></article>
        <article><Mail size={16} /><span>书信往来</span><b>{letterStatusCopy[state.letter.status]}</b></article>
      </div>

      <div className="exam-recap-summary">
        <article><span>候榜这一日</span><b>{waiting?.title ?? '旧档未记录'}</b><p>{waiting?.outcome ?? '不补写缺失日程。'}</p></article>
        <article><span>下一轮安排</span><b>{planTitle ?? planStatus}</b><p>{planOutcome ?? (planTitle ? '方向已定，准备尚未入卷。' : '尚未形成可回看的计划结果。')}{state.chapter.status === 'sealed' ? ` 第一阶段已在第 ${state.chapter.sealedDay} 日封卷${state.chapter.nextDay !== null ? `，并进入第 ${state.chapter.nextDay} 日。` : '，尚未进入次日。'}` : ''}</p></article>
        <article><span>第一份成果</span><b>{state.chapter.workMode ? provisionalExamConfig.chapter.work.options[state.chapter.workMode].title : state.chapter.nextDay !== null ? '尚未完成' : '尚未开放'}</b><p>{state.chapter.workOutcome ?? (state.chapter.nextDay !== null ? '次日已到，选择独自完成或请关系方过目。' : '封卷并进入次日后开放。')}{state.chapter.response ? ` ${state.chapter.response}` : ''}</p></article>
        <article><span>事件留痕</span><b>{events.length} 条</b><p>本纸只汇总关键节点；完整记录仍在事件流回放中。</p></article>
      </div>

      <div className="exam-recap-chapters">
        {groups.map(group => (
          <section key={group.id} className="exam-recap-chapter" aria-labelledby={`exam-recap-${group.id}`}>
            <header><span>{group.index}</span><div><h3 id={`exam-recap-${group.id}`}>{group.title}</h3><p>{group.note}</p></div></header>
            {group.events.length ? <ol>{group.events.map(event => <li key={event.seq}><span>{String(event.seq).padStart(2, '0')}</span><div><b>{examEventLabel(event, state)}</b><p>{examEventDetail(event, state)}</p></div>{event.kind === 'branch.confirmed' && <small>关系形成</small>}{event.kind === 'followup.completed' && <small>后续行动</small>}{event.kind === 'waiting.day.spent' && <small>候榜日程</small>}{event.payload.phase === 'aftermath' && <small>考后往来</small>}{event.kind.startsWith('letter.') && <small>书信</small>}{event.kind.startsWith('livelihood.') && <small>生计</small>}{event.kind.startsWith('branchplan.') && <small>分支计划</small>}{event.kind.startsWith('chapter.') && <small>{event.kind === 'chapter.worked' ? '首日成果' : event.kind === 'chapter.response-received' ? '成果回访' : '封卷'}</small>}{onOpenEvent && <button type="button" className="text-link exam-recap-event-link" aria-label={`回查事件 ${event.seq}`} onClick={() => onOpenEvent(event.seq)}>回查</button>}</li>)}</ol> : <p className="exam-recap-empty"><BookOpen size={15} />{group.empty}</p>}
          </section>
        ))}
      </div>

      <footer className="exam-recap-foot"><span><Check size={14} />只读复盘 · 事件流仍是唯一事实源</span><button type="button" className="text-link" onClick={onClose}>合上复盘纸<ArrowLeft size={13} /></button></footer>
    </motion.section>
  )
}
