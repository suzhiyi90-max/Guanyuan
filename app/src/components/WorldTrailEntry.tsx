import { useEffect, useId, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ChevronDown } from 'lucide-react'
import type { P7bWorldTrailEntry } from '../game/p7b-opening'

const sourceLabels: Readonly<Record<string, string>> = {
  'player-command': '玩家命令',
  rule: '规则结算',
  schedule: '日程调度',
  'ai-candidate': 'AI 候选',
}

/**
 * 账本事件的只读凭据行。只展示信封元数据，不展开 payload：
 * 未声明可见性的旧事件不能因审计界面变成公开事实。
 */
export function WorldTrailEntryRow({ entry, compact = false, resetKey }: {
  readonly entry: P7bWorldTrailEntry
  readonly compact?: boolean
  /** 外层切换最近 6 件／全卷时改变此值，收起不再可见的凭据。 */
  readonly resetKey?: string | number
}) {
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [resetKey])
  const reduceMotion = useReducedMotion()
  const panelId = `world-trail-credential-${useId().replace(/:/g, '')}`
  const metadata: ReadonlyArray<readonly [string, string]> = [
    ['事件 ID', entry.eventId],
    ['kind', entry.kind],
    ['来源', sourceLabels[entry.source] ?? entry.source],
    ['执行者', entry.actor],
    ['命令意图', entry.intentKind],
    ['请求号', entry.clientRequestId],
    ['目录版本', entry.registryVersion],
    ['schemaVersion', String(entry.schemaVersion)],
  ]

  return (
    <li data-trail-seq={entry.seq} data-credential-open={open ? 'true' : 'false'}>
      <div className="world-trail-summary">
        {compact ? <i>{entry.seq}</i> : <small>{entry.seq}</small>}
        <span>{entry.label}</span>
        <em>
          {compact
            ? `入卷 ${entry.at ?? '未载时'}`
            : `入卷 ${entry.at ?? '时点不可投影'}`}
          {entry.requestAt !== entry.at && ` · 发起 ${entry.requestAt ?? (compact ? '未载时' : '时点不可投影')}`}
        </em>
        <button
          type="button"
          className="world-trail-credential-toggle"
          data-trail-credential={entry.seq}
          aria-label={`${open ? '收起' : '查看'}第 ${entry.seq} 件凭据`}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(value => !value)}
        >
          <ChevronDown size={11} aria-hidden="true" />
          <span>凭据</span>
        </button>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            className="world-trail-credential"
            data-trail-credential-panel={entry.seq}
            role="region"
            aria-label={`第 ${entry.seq} 件账本凭据`}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: reduceMotion ? 0 : .18, ease: 'easeOut' }}
          >
            <div className="world-trail-credential-inner">
              <dl>
                {metadata.map(([term, value]) => (
                  <div key={term}>
                    <dt>{term}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <p data-envelope-declared={entry.envelopeDeclared ? 'true' : 'false'}>
                {entry.envelopeDeclared
                  ? '原事件已声明上述目录与 schema 版本 · 只读展示'
                  : `原事件未声明目录／schema；只读按 ${entry.registryVersion}／${entry.schemaVersion} 解释，未回填`}
              </p>
              <small>业务载荷不在此展开；正文与文书只显示已投影内容</small>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  )
}
