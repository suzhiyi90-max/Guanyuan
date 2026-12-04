/**
 * C-R4B2 / C-Q7 PlayerGoal：两条真实命令路径。
 * ① 正式玩家首立 → 改立 → 重放；② 无玩家、非法来源、空志向与倒填时点均零写入。
 */
import { brandedId, field, type JsonValue, type WorldTime } from '../src/domain'
import {
  createInMemoryWorldAdapter,
  createWorldDomainEventRegistry,
  initializeWorldThroughPorts,
  type PersonCreationData,
  type WorldBootstrapRequest,
} from '../src/application'

const now: WorldTime = { day: 1, period: '晨' }
const worldId = brandedId<'WorldId'>('world-player-goal-contract')
const registry = createWorldDomainEventRegistry()
const adapter = createInMemoryWorldAdapter({ worldId, worldStartTime: now, registry })
const assert = (condition: unknown, message: string) => { if (!condition) throw new Error(message) }
const head = async () => {
  const aggregate = await adapter.queries.read(worldId)
  assert(aggregate, 'aggregate missing')
  return aggregate!.streamHead
}
const submit = (input: {
  clientRequestId: string
  intentKind: string
  payload: JsonValue
  source?: 'player-command' | 'rule'
  requestedAt?: WorldTime
  expectedHead?: Awaited<ReturnType<typeof head>>
}) => adapter.commands.submit({
  worldId,
  actor: 'owner:player-goal-contract',
  source: input.source ?? 'player-command',
  clientRequestId: input.clientRequestId,
  intentKind: input.intentKind,
  requestedAt: input.requestedAt ?? now,
  expectedHead: input.expectedHead ?? { kind: 'genesis', seq: 0 },
  payload: input.payload,
})

const bootstrap: WorldBootstrapRequest = {
  worldId,
  seed: 'player-goal-contract-seed',
  scenarioPackId: 'scenario:player-goal-contract',
  rulesetVersion: 'ruleset-player-goal-1',
  contentPackVersion: 'content-player-goal-1',
  worldTime: now,
  locationCode: 'pei-county',
  roleSlots: [{ roleCode: 'contract-npc', tier: 'county', minCount: 1, maxCount: 1 }],
  namePool: { surnames: ['待'], givenNames: ['定'] },
  historicalMinisters: [],
}
const prefix = 'player-goal-contract'
const person: PersonCreationData = {
  id: brandedId<'PersonId'>('person:player-goal-contract'),
  displayName: '立志玩家',
  birth: field.unknown,
  capability: brandedId<'CapabilityRef'>(`${prefix}:capability`),
  stateDomains: {
    body: brandedId<'BodyScopeRef'>(`${prefix}:body`),
    mind: brandedId<'MindScopeRef'>(`${prefix}:mind`),
    knowledge: brandedId<'KnowledgeScopeId'>(`${prefix}:knowledge`),
    goals: [],
    scheduleScope: brandedId<'ScheduleScopeId'>(`${prefix}:schedule`),
    economy: brandedId<'EconomyScopeId'>(`${prefix}:economy`),
    location: brandedId<'LocationStateRef'>(`${prefix}:location`),
  },
  history: brandedId<'LifeHistoryRef'>(`${prefix}:history`),
}
const playerGoal = (aspirationCode: string, statement: string, chosenAt = now, id = 'player') => ({
  playerGoal: { id, aspirationCode, statement, chosenAt },
}) as unknown as JsonValue

assert(registry.frozen && registry.registryVersion === '1.7.0' && registry.schemas.length === 38,
  'current registry is not frozen at 1.7.0/38')
assert((await initializeWorldThroughPorts(bootstrap, adapter)).status === 'ready', 'world initialization failed')
const created = await submit({
  clientRequestId: 'player-goal:person', intentKind: 'person.create',
  payload: { person, origin: { kind: 'player-character' } } as unknown as JsonValue,
  expectedHead: await head(),
})
assert('eventId' in created, `player creation failed: ${JSON.stringify(created)}`)

// 路径①：首次立志与再次选择都追加事件，当前值只由账本重放决定。
const firstHead = await head()
const first = await submit({
  clientRequestId: 'player-goal:first', intentKind: 'player.goal.choose',
  payload: playerGoal('integrity', '守住分寸'), expectedHead: firstHead,
})
assert('eventId' in first && adapter.readLedger().events.at(-1)?.registryVersion === '1.7.0'
  && adapter.readLedger().events.at(-1)?.schemaVersion === 1,
`first choice did not carry the frozen envelope: ${JSON.stringify(first)}`)
const beforeDuplicate = adapter.readLedger().events.length
const duplicate = await submit({
  clientRequestId: 'player-goal:first', intentKind: 'player.goal.choose',
  payload: playerGoal('integrity', '守住分寸'), expectedHead: firstHead,
})
assert(duplicate.status === 'duplicate' && adapter.readLedger().events.length === beforeDuplicate,
  `same clientRequestId appended a duplicate goal: ${JSON.stringify(duplicate)}`)
const second = await submit({
  clientRequestId: 'player-goal:second', intentKind: 'player.goal.choose',
  payload: playerGoal('achievement', '做成实事'), expectedHead: await head(),
})
assert('eventId' in second, `goal change failed: ${JSON.stringify(second)}`)
const goalEvents = adapter.readLedger().events.filter(event => event.kind === 'player.goal.chosen')
const aggregate = await adapter.queries.read(worldId)
assert(goalEvents.length === 2
  && (goalEvents[0]?.payload as { playerGoal?: { aspirationCode?: string } }).playerGoal?.aspirationCode === 'integrity'
  && aggregate?.planning.playerGoal?.aspirationCode === 'achievement'
  && aggregate.planning.playerGoal.statement === '做成实事'
  && aggregate.planning.goals.length === 0,
'goal history, current singleton, or NPC Goal isolation drifted')

// 路径②：来源、身份、schema 与请求时点违规均不得改变账本或当前投影。
const beforeRejected = adapter.readLedger().events.length
const rejected = await Promise.all([
  submit({ clientRequestId: 'player-goal:rule', intentKind: 'player.goal.choose', source: 'rule',
    payload: playerGoal('network', '结同道'), expectedHead: await head() }),
  submit({ clientRequestId: 'player-goal:empty', intentKind: 'player.goal.choose',
    payload: playerGoal(' ', '空代码'), expectedHead: await head() }),
  submit({ clientRequestId: 'player-goal:past', intentKind: 'player.goal.choose',
    payload: playerGoal('survival', '倒填', { day: 1, period: '夜' }), expectedHead: await head() }),
  submit({ clientRequestId: 'player-goal:wrong-id', intentKind: 'player.goal.choose',
    payload: playerGoal('network', '错误身份', now, 'npc'), expectedHead: await head() }),
])
const rejectionReasons = rejected.map(result => result.status === 'rejected' ? result.reason : null)
assert(rejected.every(result => result.status === 'rejected')
  && rejectionReasons[2] === 'world-command-player-goal-request-time-mismatch'
  && adapter.readLedger().events.length === beforeRejected,
`invalid choices wrote facts or bypassed the pre-append goal gate: ${JSON.stringify(rejected)}`)

// 同一正式世界里的 NPC Goal 仍走原链，只增加 Goal 集合，不覆盖 PlayerGoal。
const npc = (await adapter.queries.read(worldId))?.persons.find(candidate => candidate.id !== person.id)
if (!npc) throw new Error('NPC fixture missing')
const npcGoal = await submit({
  clientRequestId: 'player-goal:npc-goal', intentKind: 'goal.create', source: 'rule',
  payload: { goal: {
    id: brandedId<'GoalId'>('goal:player-goal-contract:npc'), person: npc.id,
    statement: 'NPC 自己的志向', priority: 2, visibility: { observer: 'player', level: 'private' },
  } } as unknown as JsonValue,
  expectedHead: await head(),
})
const withNpcGoal = await adapter.queries.read(worldId)
assert('eventId' in npcGoal
  && withNpcGoal?.planning.goals.some(goal => goal.person === npc.id && goal.statement === 'NPC 自己的志向')
  && withNpcGoal.planning.playerGoal?.aspirationCode === 'achievement',
'NPC goal.created leaked into or displaced the singleton PlayerGoal')

const noPlayerWorldId = brandedId<'WorldId'>('world-player-goal-no-player')
const noPlayer = createInMemoryWorldAdapter({ worldId: noPlayerWorldId, worldStartTime: now, registry })
assert((await initializeWorldThroughPorts({ ...bootstrap, worldId: noPlayerWorldId }, noPlayer)).status === 'ready',
  'playerless world initialization failed')
const noPlayerAggregate = await noPlayer.queries.read(noPlayerWorldId)
const noPlayerEventCount = noPlayer.readLedger().events.length
const withoutPlayer = await noPlayer.commands.submit({
  worldId: noPlayerWorldId, actor: 'owner:no-player', source: 'player-command',
  clientRequestId: 'player-goal:no-player', intentKind: 'player.goal.choose', requestedAt: now,
  expectedHead: noPlayerAggregate!.streamHead, payload: playerGoal('integrity', '不应入卷'),
})
assert(withoutPlayer.status === 'rejected'
  && withoutPlayer.reason === 'world-command-player-goal-player-missing'
  && noPlayer.readLedger().events.length === noPlayerEventCount
  && (await noPlayer.queries.read(noPlayerWorldId))?.planning.playerGoal === null,
'goal without a formal player was not rejected by the pre-append gate with zero writes')

console.log('PlayerGoal contract: 2 paths passed (first/change/replay; invalid/no-player zero writes)')
