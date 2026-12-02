/**
 * P7b 交接 B / 正式卷尾迹视图的断档分支（纯视图契约）。
 *
 * 为什么不走浏览器：断档必须让账本 seq 真的缺号，而产品侧不允许为验收改写账本
 * （不改 seq、不补写、不迁移）。因此这里只对 `describeFormalWorld` 的只读视图
 * 喂一份「已断档」的读取结果，验证它如实报断档、原样透传尾迹、且不改任何入参。
 */
import { describeFormalWorld } from '../src/game/formal-world-status'
import type { P7bOpeningReceipt, P7bWorldTrail } from '../src/game/p7b-opening'

let passed = 0
const ok = (label: string, condition: boolean): void => {
  if (!condition) throw new Error(`FAIL ${label}`)
  passed += 1
}

const gappedTrail: P7bWorldTrail = Object.freeze({
  entries: Object.freeze([
    Object.freeze({ seq: 1, kind: 'world.initialized', label: '建立世界', at: '嘉靖二年正月初一' }),
    Object.freeze({ seq: 3, kind: 'person.created', label: '立玩家履历', at: '嘉靖二年正月初一' }),
  ]),
  allEntries: Object.freeze([
    Object.freeze({ seq: 1, kind: 'world.initialized', label: '建立世界', at: '嘉靖二年正月初一' }),
    Object.freeze({ seq: 3, kind: 'person.created', label: '立玩家履历', at: '嘉靖二年正月初一' }),
  ]),
  total: 2,
  head: 3,
  contiguous: false,
})

const receipt: P7bOpeningReceipt = Object.freeze({
  worldId: 'world:w6:00000000-0000-4000-8000-000000000001',
  personId: 'person:test',
  displayName: '陈生',
  genesisEventId: 'event:test',
  scenarioPackId: 'scenario:p7b-jiajing-2-peixian',
  rulesetVersion: 'ruleset:p7b-provisional-1',
  contentPackVersion: 'content:test',
  locationCode: 'pei-county',
  calendarLabel: '嘉靖二年正月初一',
  configCurrent: true,
  eventCount: 3,
  personCount: 1,
  relationCount: 0,
  streamHead: 3,
  trail: gappedTrail,
  documentBoard: Object.freeze({ documents: Object.freeze([]), reports: Object.freeze([]), reportPlan: 'fresh' as const, issueCount: 0, total: 0 }),
})
const frozenInput = JSON.stringify(receipt)

const gapped = describeFormalWorld({ status: 'ready', receipt })
ok('gapped state stays ready', gapped.state === 'ready')
ok('gapped trail passes through unchanged', gapped.trail === gappedTrail && gapped.trail.entries.length === 2)
ok('gapped full replay passes through unchanged', gapped.trail.allEntries === gappedTrail.allEntries && gapped.trail.total === 2)
ok('gapped note reports the gap instead of repairing it', gapped.trailNote === '序列断档（头 3）· 须复核，不自动修复')
ok('gapped headline keeps the approved calendar label', gapped.headline.includes('嘉靖二年正月初一') && gapped.headline.includes('已入卷 3 件'))
ok('view does not mutate its input', JSON.stringify(receipt) === frozenInput)

const contiguous = describeFormalWorld({
  status: 'ready',
  receipt: Object.freeze({
    ...receipt,
    trail: Object.freeze({ entries: gappedTrail.entries, allEntries: gappedTrail.entries, total: 2, head: 2, contiguous: true }),
  }),
})
ok('contiguous note names the exact range', contiguous.trailNote === '序列 1–2 连续 · 只读投影')

for (const status of ['missing', 'incomplete', 'rejected'] as const) {
  const view = status === 'missing'
    ? describeFormalWorld({ status })
    : status === 'incomplete'
      ? describeFormalWorld({ status, worldId: 'world:w6:pending' })
      : describeFormalWorld({ status, reason: 'p7b-opening-ledger-missing' })
  ok(`${status} carries an empty trail`, view.trail.entries.length === 0 && view.trailNote === '' && view.trail.contiguous)
}

console.log(`formal-world trail view: passed ${passed}/${passed}`)
