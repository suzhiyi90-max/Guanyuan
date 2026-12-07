import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, BookMarked, BookOpen, Calculator, Check, ChevronRight, ClipboardList, Coffee, FileSearch, Files, Footprints, Gift, Landmark, Map, MoonStar, PackageOpen, ScrollText, Search, Stamp, Sun, UserRound, UsersRound, Waves, X } from 'lucide-react'
import { PeriodLight, RiverProjection, SceneArt } from './components/SceneArt'
import { ScenePresence } from './components/ScenePlate'
import { AtlasDrawer, type AtlasView } from './components/AtlasDrawer'
import { LocationScene, type LocationAnchorId, type LocationSceneId } from './components/LocationScene'
import { SettlementScene, type SettlementAnchorId } from './components/SettlementScene'
import { DocumentWorkspace } from './components/DocumentWorkspace'
import { BanquetModal, DaySummary, DrawerFrame, GoalPrologue, IntelligenceDrawer, PlanDrawer, type IntelligenceFilter } from './components/Overlays'
import { PersonPanel } from './components/PersonPanel'
import type { ArchivePage } from './components/PersonArchive'
import { LedgerSection, LifeSection, PeopleSection, TodayAside } from './components/Sections'
import { AffairsSection } from './components/AffairsSection'
import { EvidenceBoard } from './components/EvidenceBoard'
import { SigningSeal } from './components/SigningSeal'
import { OfficialReview } from './components/OfficialReview'
import { WorldEventCard } from './components/WorldEventCard'
import { EpilogueCard, type LocateKind } from './components/EpilogueCard'
import { ImperialExamPreview } from './components/ImperialExamPreview'
import { P7bOpening } from './components/P7bOpening'
import { PowerFolio } from './components/PowerLedger'
import { RuleBook } from './components/RuleBook'
import { CausalitySheet } from './components/CausalityPaper'
import { DebtLedger } from './components/DebtLedger'
import { ProfileFolio } from './components/ProfileFolio'
import { BriefDraft } from './components/BriefDraft'
import { RuleBookContext } from './ruleContext'
import { FocusContext, type FocusTarget } from './focusContext'
import { FocusBridge } from './components/FocusBridge'
import { PaperTexture } from './components/PaperTexture'
import { ReadPrefs } from './components/ReadPrefs'
import { RuntimeStartupGate } from './components/RuntimeStartupGate'
import { ReadingRibbon } from './components/ReadingRibbon'
import { type RecentSpot } from './components/RecentlyRead'
import { type ReadAcrossTarget } from './components/ReadAcross'
import { placeSpecs, recordPlace, type PlaceId } from './placeTrail'
import { lastReviewOrigin, originLabels, recordReviewOrigin, useReviewTrail, type ReviewOrigin } from './reviewTrail'
import { readView } from './viewMemory'
import { folioSpecs, type FolioKey } from './folioIndex'
import { serializePortableSaveEnvelope, type PortableSaveEnvelope } from './persistence/portable-save-export'
import { useReadPrefs } from './readPrefs'
import { installSoundHooks } from './audio'
import { worldEvents, type WorldEvent } from './game/schedule'
import { AnimatedNumber } from './components/AnimatedNumber'
import { goals, people } from './data'
import { streetStationOf, type CityLocationId, type StreetStationId } from './city'
import { goalReckoningOf, officialAvailableOf, periods, useGuanyuanGame, verdictOf } from './game/useGame'
import { routeCommandFeedback } from './game/commandFeedback'
import { refusalFeedback } from './game/command-refusal'
import { previewFixtureLabel, previewFixtureScopeLabel } from './game/region-scope'
import { loadP7bOpening } from './game/p7b-opening'
import { describeFormalWorld, type FormalWorldReturnTarget, type FormalWorldView } from './game/formal-world-status'
import { useNarrator } from './narrative/useNarrator'
import { effectById } from './narrative/effects'
import { findGeneratedEvent } from './narrative/store'
import type { GeneratedEvent, NarrationIntent } from './narrative/types'
import { NarrationCard } from './components/NarrationCard'
import { NarratorConfig } from './components/NarratorConfig'
import { ambientPeopleOf, presentPeopleOf } from './game/presence'
import type { EchoFocus, PowerContext, PowerHandler, PowerHandlers } from './power'
import type { ClueSource, DocMode, OfficialActionId, OverlayId, SceneId, SectionId } from './types'
import type { LedgerReportChoice } from './game/model'

const navItems = [
  { id: 'today' as SectionId, label: '今日', icon: Landmark },
  { id: 'cases' as SectionId, label: '案卷', icon: Files },
  { id: 'affairs' as SectionId, label: '事务', icon: ClipboardList },
  { id: 'people' as SectionId, label: '人情', icon: UsersRound },
  { id: 'ledger' as SectionId, label: '账房', icon: Calculator },
  { id: 'life' as SectionId, label: '生活', icon: Coffee },
]
const dayNames = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一']
const sceneOrder: SceneId[] = ['county', 'river', 'study']
// FE-082：回跳纸签第二行只说「回到哪一小节」，不改任何业务含义。
const epilogueDetails: Record<LocateKind, string> = {
  document: '案卷 · 原件',
  evidence: '证据链',
  affairs: '事务盘 · 十日时钟',
  review: '上宪批答',
  gift: '礼簿',
  intel: '情报台账',
  ledger: '账房 · 三数',
  causality: '因果纸',
}
const logDetails: Record<'affairs' | 'document' | 'intel', string> = {
  affairs: '事务盘 · 十日时钟',
  document: '案卷 · 原件',
  intel: '情报台账',
}
// FE-085：最近看过只写「表面 + 小节」，用作纸签文字，不改任何业务含义。
const docModeLabel: Record<DocMode, string> = { dossier: '卷宗', original: '原件', reading: '释文', compare: '对勘' }
const overlayLabels: Partial<Record<NonNullable<OverlayId>, string>> = {
  document: '案卷', intelligence: '情报台账', plan: '抢护委牌', banquet: '接风宴', person: '人物卷', opening: '正式开局卷',
  evidence: '证据链', review: '上宪批答', world: '世界事件卡', epilogue: '章末四页', atlas: '舆图',
  location: '地点纸', power: '权界纸', rule: '则例册', causality: '因果纸', debt: '人情簿', brief: '拟稿', goal: '志向纸', profile: '自我履历',
}
const sectionLabels: Record<SectionId, string> = { today: '今日案头', cases: '案卷', affairs: '事务盘', people: '人情', ledger: '账房', life: '生活' }
const powerHandlerLabels: Record<PowerHandler, string> = {
  document: '案卷 · 原件', plan: '抢护委牌', ledger: '账房 · 三数', review: '上宪批答', evidence: '证据链', intel: '情报台账',
  banquet: '接风宴', epilogue: '章末四页', atlas: '一县舆图', life: '生活 · 礼簿',
  'scene:county': '县衙 · 签押房', 'scene:river': '东堤 · 旧闸险工', 'scene:study': '县衙 · 夜书房',
  'person:expert': '顾逢源 · 人物卷', 'person:xiancheng': '林绍棠 · 人物卷', 'person:zhubu': '王慎之 · 人物卷',
  'person:liangshang': '阮裕丰 · 人物卷', 'person:gentry': '桑鹤龄 · 人物卷', 'person:foreman': '赵九河 · 人物卷',
}
type FormalEntryOrigin = 'goal' | 'affairs' | 'today' | 'desk' | 'other'
type ReturnSpot = { label: string; detail: string; overlay: OverlayId | null; section: SectionId; scrollTop: number; filter?: IntelligenceFilter; debtFocusId?: string; focusSelector?: string; parent?: ReturnSpot | null; formalEntry?: FormalEntryOrigin }

export default function App() {
  const game = useGuanyuanGame()
  if (game.startup.status !== 'ready') {
    return <RuntimeStartupGate startup={game.startup} onSelect={game.chooseSavedWorld} onRetry={game.retryStartup} onStartFresh={game.startFreshWithoutArchive} onListWorlds={game.listSavedWorlds} onDeleteWorld={game.deleteSavedWorld} />
  }
  return <GameApp game={game} />
}

function GameApp({ game }: { game: ReturnType<typeof useGuanyuanGame> }) {
  const { state, toast, notify, dismissToast } = game

  // FE-080 跨屏跳转后留一枚「回 · 上一处」，只记表面与焦点，不改业务、不写存档。
  // FE-082 再补来处小节与滚轴位置：回来时不再落在纸页顶端。
  const [returnSpot, setReturnSpot] = useState<ReturnSpot | null>(null)
  const [evidenceFocus, setEvidenceFocus] = useState<string | null>(null)
  // FE-177：证据板展开态 lifted 到 App，跨来源回跳保留原查验面板（与来源焦点 evidenceFocus 分离）。
  const [evidenceExpanded, setEvidenceExpanded] = useState<string | null>(null)
  // FE-176：情报筛选 lifted 到 App，跨来源回查经 returnSpot 捕获/恢复，抽屉重挂不丢档。
  const [intelFilter, setIntelFilter] = useState<IntelligenceFilter>('存疑')
  const [intelInitialFocus, setIntelInitialFocus] = useState<string | null>(null)
  // FE-090：回跳落位后短暂留一枚「已归位」纸角，只说明看见了，不改任何状态。
  const [arrivedSpot, setArrivedSpot] = useState<string | null>(null)
  const arrivedTimer = useRef<number | null>(null)
  // FE-132：批阅来处只多记一枚滚轴位置（会话内存），「回那处」不再落在纸页顶端。
  const reviewOriginScroll = useRef<Partial<Record<ReviewOrigin, number>>>({})
  const [prologueDone, setPrologueDone] = useState(() => Boolean(state.goalId))
  // A verified restore resumes the existing life; never leave the first-life prologue over it.
  useEffect(() => { if (game.resumed) setPrologueDone(true) }, [game.resumed])
  // FE-236：立志纸卸载后浏览器把焦点甩回 body，键盘用户须多按一次 Tab 才能操作主导航。
  // 主壳揭示（首次开局或恢复进档）且无叠层在顶时，把焦点持位到主导航当前页按钮；只移焦点，不触发点击。
  useEffect(() => {
    if (!prologueDone) return
    holdReturnFocus(['.main-nav button.active', '.main-nav .nav-items button', '.main-nav button'])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prologueDone])
  const [activeSection, setActiveSection] = useState<SectionId>('today')
  const [scene, setScene] = useState<SceneId>('county')
  const [sceneDirection, setSceneDirection] = useState(1)
  const [overlay, setOverlay] = useState<OverlayId>(null)
  const [daybreak, setDaybreak] = useState(false)
  const reduceMotion = useReducedMotion()
  const [readPrefs, patchReadPrefs] = useReadPrefs()
  // FE-083：初到三签只在首次进入出现；「知道」写进本机阅览偏好同档，「先收起」只在本组件折成书签。
  const [guideClosed, setGuideClosed] = useState(false)
  const [guideReplay, setGuideReplay] = useState(false)
  const [docMode, setDocMode] = useState<DocMode>('original')
  // FE-093：源选中时给卷宗一个一次性的批阅焦点；普通开卷则回上次批阅组。
  const [docFocusHint, setDocFocusHint] = useState<string | null>(null)
  const [selectedCompare, setSelectedCompare] = useState<string[]>([])
  const [selectedLedger, setSelectedLedger] = useState<string[]>([])
  const [selectedPersonId, setSelectedPersonId] = useState('expert')
  // FE-164/165：全貌档案页状态 lifted 到 App，回跳（captureSpot/returnToSpot）回来时不丢子页上下文。
  const [personArchive, setPersonArchive] = useState<ArchivePage | null>(null)
  const [profileAnchor, setProfileAnchor] = useState('identity')
  const [powerContext, setPowerContext] = useState<PowerContext>('seat')
  const [powerEchoFocus, setPowerEchoFocus] = useState<EchoFocus>('clue')
  const [atlasEntry, setAtlasEntry] = useState<{ view: AtlasView, location: CityLocationId, node?: string, streetId?: StreetStationId }>({ view: 'map', location: 'county' })
  const [locationScene, setLocationScene] = useState<LocationSceneId>('ferry')
  const [locationAnchor, setLocationAnchor] = useState<LocationAnchorId>('boat')
  const [settlementAnchor, setSettlementAnchor] = useState<SettlementAnchorId>('market')
  const [ruleFocus, setRuleFocus] = useState<string | undefined>(undefined)
  const [lifeDestination, setLifeDestination] = useState<{ space: 'gift' | 'home' | 'street', streetId: StreetStationId, version: number }>({ space: 'gift', streetId: 'tea', version: 0 })
  // FE-064 / FE-065 跨屏回查：只带「看哪张纸、是谁」的界面请求，不携带业务状态、不写存档。
  const [peopleRequest, setPeopleRequest] = useState<{ id?: string, view?: 'network', version: number } | null>(null)
  const [clockRequest, setClockRequest] = useState<{ day: number, version: number } | null>(null)
  const [debtFocusId, setDebtFocusId] = useState<string | null>(null)
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null)
  const [focusNonce, setFocusNonce] = useState(0)
  // C-62 回查焦点：只带目标纸片 id 与重播序号，不携带业务状态、不写存档。
  const focusOn = useCallback((target: FocusTarget) => { setFocusTarget(target); setFocusNonce(current => current + 1) }, [])
  const focusApi = useMemo(() => ({ key: focusTarget, nonce: focusNonce, focusOn }), [focusTarget, focusNonce, focusOn])

  useEffect(() => {
    if (activeSection !== 'life' && lifeDestination.space !== 'gift') {
      setLifeDestination({ space: 'gift', streetId: 'tea', version: 0 })
    }
  }, [activeSection, lifeDestination.space])

  const period = periods[state.periodIndex]
  const selectedPerson = useMemo(() => people.find(p => p.id === selectedPersonId) ?? people[0], [selectedPersonId])
  const currentGoal = goals.find(g => g.id === state.goalId)
  const audited = state.completedActions.includes('audit')
  const docRemembered = state.completedActions.includes('doc-remembered')
  const ledgerRemembered = state.completedActions.includes('ledger-remembered')
  const taskStarted = Boolean(state.plan)

  // C-92 存档案卷：只取既有状态的摘要；导出是本地下载，既不读存档结构也不写回。
  const saveSummary = useMemo(() => ({
    day: state.day,
    period,
    goal: currentGoal?.title ?? null,
    funds: state.privateFunds,
    clues: state.clues.length,
    plan: state.plan?.detail ?? null,
    restored: game.restored,
    // R7/C-R7：存档属预览夹具世界，明示作用域，避免被当作嘉靖二年沛县正式档。
    scopeLabel: previewFixtureScopeLabel(),
    events: Object.keys(game.worldEventTimes).length,
  }), [state.day, period, currentGoal, state.privateFunds, state.clues.length, state.plan, game.restored, game.worldEventTimes])

  // P7b 交接 A：正式开局卷的只读状态。案头与存档共用一份视图，不写世界、不写身份、不迁移旧档。
  const [formalWorld, setFormalWorld] = useState<FormalWorldView | null>(null)
  const [formalWorldReturnTarget, setFormalWorldReturnTarget] = useState<FormalWorldReturnTarget | null>(null)
  const refreshFormalWorld = useCallback(async () => {
    setFormalWorld(describeFormalWorld(await loadP7bOpening()))
  }, [])
  useEffect(() => { void refreshFormalWorld() }, [refreshFormalWorld])
  const formalWorldWasOpen = useRef(false)
  useEffect(() => {
    const justClosed = formalWorldWasOpen.current && overlay !== 'opening'
    formalWorldWasOpen.current = overlay === 'opening'
    // 所有离开路径（收起、回来处浮签、Esc、场景转场）共用同一账本重读，不能只刷新按钮出口。
    if (justClosed) void refreshFormalWorld()
  }, [overlay, refreshFormalWorld])

  const exportSave = useCallback(async () => {
    const result = await game.exportPortableSavePackage()
    if (result.status !== 'exported') {
      const messages: Record<string, string> = {
        'not-saved-yet': '本局尚未完成首次本机自动存档，请等待存档写入后再导出。',
        'save-pending': '本机自动存档仍在写入，请稍后再导出。',
        'world-mismatch': '当前人生与本机存档不一致，已停止导出。',
        'chain-corrupt': '存档链校验未通过，未生成导出文件。',
        'schema-unsupported': '存档版本暂不支持便携导出。',
        'checksum-failed': '校验摘要生成失败，未生成导出文件。',
        'file-too-large': '存档超过便携文件大小上限，未生成导出文件。',
        'storage-error': '本机存档读取失败，未生成导出文件。',
      }
      notify('便携存档未导出', messages[result.issue] ?? `存档读取失败：${result.issue}`)
      throw new Error(result.issue)
    }
    const envelope: PortableSaveEnvelope = result.envelope
    const serialized = serializePortableSaveEnvelope(envelope)
    if (serialized.status !== 'serialized') {
      notify('便携存档未导出', '存档超过 128 MiB 上限，未生成导出文件。')
      throw new Error(serialized.issue)
    }
    const blob = new Blob([serialized.content], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    const date = new Date().toISOString().slice(0, 10)
    const safeWorld = String(envelope.worldId).replace(/[^a-zA-Z0-9-]/gu, '').slice(-12) || 'world'
    anchor.href = url
    anchor.download = `观远-便携存档-${date}-第${state.day}日-${safeWorld}.json`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1200)
    notify('便携存档包已导出', `第${dayNames[state.day - 1]}日 · ${period} · 完整校验链 · 仅下载到本机`)
  }, [game, state.day, period, notify])

  // FE-083：案头压角三签，只在本机没有存档的新局、且还没看过时出现。
  const guideOpen = prologueDone && overlay !== 'goal' && (!readPrefs.guide || guideReplay) && !guideClosed
  const dismissGuide = () => { setGuideClosed(true); setGuideReplay(false); patchReadPrefs({ guide: true }) }
  // 「指给我看」：三签收起，落一处既有区域并留朱砂环；不写存档、不推进时段。
  const pointGuide = (target: FocusTarget) => { setGuideClosed(true); setGuideReplay(false); focusOn(target) }
  const replayGuide = () => { setGuideClosed(false); setGuideReplay(true) }

  // FE-085：最近看过只记「表面 + 小节」，至多四条；只存内存，刷新即散。
  const [recent, setRecent] = useState<RecentSpot[]>([])
  useEffect(() => {
    let spot: RecentSpot | null = null
    if (!overlay) {
      spot = { key: `section:${activeSection}`, label: sectionLabels[activeSection], section: activeSection, overlay: null }
    } else if (overlay !== 'summary' && overlay !== 'signing' && overlay !== 'desk') {
      const label = overlayLabels[overlay]
      if (label) {
        spot = {
          key: overlay === 'document' ? `document:${docMode}` : `overlay:${overlay}`,
          label,
          detail: overlay === 'document' ? docModeLabel[docMode] : undefined,
          section: activeSection,
          overlay,
          docMode: overlay === 'document' ? docMode : undefined,
        }
      }
    }
    if (!spot) return
    setRecent(current => current[0]?.key === spot!.key ? current : [spot!, ...current.filter(item => item.key !== spot!.key)].slice(0, 4))
  }, [overlay, activeSection, docMode])
  const recentForDesk = useMemo(() => recent.slice(1), [recent])
  const jumpRecent = (spot: RecentSpot) => {
    if (spot.docMode) setDocMode(spot.docMode)
    setOverlay(spot.overlay)
    setActiveSection(spot.section)
  }

  // FE-089：只把 data-sound 标成可分发的声音提示；音源未接入，不产生任何声音。
  useEffect(() => installSoundHooks(), [])

  useEffect(() => {
    if (game.restored && state.goalId) {
      notify('已接上上次的案头', `第${dayNames[state.day - 1]}日 · ${period} / 本地存档自动保留`)
    }
    // 仅在挂载时提示一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && overlay !== 'summary' && overlay !== 'signing') setOverlay(null)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [overlay])

  // FE-154：叠层焦点链——记下「从无叠层到有叠层」那一刻的焦点控件，叠层全退且焦点落到 body 时归还。
  // 二级叠层（履历→章末、舆图→地点纸）打开时原触发器随上一层卸载，useOverlayDialog 的来源已失效，须由本链兜底。
  const overlayOriginRef = useRef<HTMLElement | null>(null)
  const prevOverlayRef = useRef<OverlayId>(null)
  useEffect(() => {
    const prev = prevOverlayRef.current
    if (prev === null && overlay !== null) {
      const active = document.activeElement
      overlayOriginRef.current = active instanceof HTMLElement && active !== document.body ? active : null
    }
    prevOverlayRef.current = overlay
    if (prev !== null && overlay === null) {
      const origin = overlayOriginRef.current
      overlayOriginRef.current = null
      if (!origin || !origin.isConnected) return
      // 退场动画期间叠层仍在 DOM、焦点仍在其内，须等其真正卸载（焦点落到 body）再归还；期间若又有新叠层接上即停。
      let tries = 0
      const restore = () => {
        if (prevOverlayRef.current !== null) return
        const active = document.activeElement
        if (active === origin) return
        if (!active || active === document.body) { origin.focus({ preventScroll: true }); return }
        if (tries < 40) { tries += 1; requestAnimationFrame(restore) }
      }
      requestAnimationFrame(restore)
    }
  }, [overlay])

  // FE-093：统一开卷入口。focus 只作一次性的批阅提示，不写存档、不改选证。
  const openDocument = (nextMode: DocMode, focus: string | null = null) => {
    setDocFocusHint(focus)
    setDocMode(nextMode)
    setOverlay('document')
  }
  const openDocumentRoute = (target: 'review' | 'evidence' | 'epilogue', detail: string) => {
    setReturnSpot({ ...captureSpot('案卷', `${docModeLabel[docMode]} · ${detail}`), parent: returnSpot })
    if (target === 'review') { setOverlay('review'); focusOn('review-actions') }
    else setOverlay(target)
  }
  const openEvidenceFromIntelligence = () => {
    setReturnSpot({ ...captureSpot('情报台账', '证据链 · 矛盾并置'), parent: returnSpot })
    setOverlay('evidence')
  }

  const navigate = (id: SectionId) => {
    setReturnSpot(null)
    if (id === 'cases') {
      setActiveSection('today')
      openDocument('dossier')
      return
    }
    setOverlay(null)
    setActiveSection(id)
  }

  const changeScene = (next: SceneId) => {
    recordPlace(next)
    if (next === scene) return
    setSceneDirection(sceneOrder.indexOf(next) >= sceneOrder.indexOf(scene) ? 1 : -1)
    setScene(next)
  }

  const toggleSelection = (id: string, kind: 'document' | 'ledger') => {
    const setter = kind === 'document' ? setSelectedCompare : setSelectedLedger
    setter(current => current.includes(id) ? current.filter(item => item !== id) : current.length >= 3 ? [...current.slice(1), id] : [...current, id])
  }

  const openSource = (source: ClueSource, refs?: string[]) => {
    // FE-176：跨来源回查先封存当前表面、分区与滚动位置，目标表面保留统一「回原处」入口。
    const originLabel = overlay === 'evidence' ? '证据板' : overlay === 'intelligence' ? '情报台账' : '来源查验'
    const sourceLabel = source === 'document' ? '文书' : source === 'ledger' ? '账房' : '东堤'
    setReturnSpot(captureSpot(originLabel, `回查 · ${sourceLabel}${refs?.length ? ` · ${refs.join('、')}` : ''}`, overlay === 'intelligence' ? '.intelligence-drawer .drawer-scroll' : overlay === 'evidence' ? '.evidence-board .evidence-scroll' : undefined))
    if (overlay === 'evidence' && refs?.[0]) setEvidenceFocus(refs[0])
    if (source === 'document') {
      if (refs) setSelectedCompare(refs)
      openDocument('compare', refs?.[0] ?? null)
      focusOn('document-original')
      return
    }
    setOverlay(null)
    if (source === 'ledger') {
      if (refs) setSelectedLedger(refs)
      setActiveSection('ledger')
      focusOn('ledger-three')
      return
    }
    setOverlay(null)
    setActiveSection('today')
    changeScene('river')
  }

  const handleRememberDoc = () => {
    if (game.rememberDocument(selectedCompare) === 'ok') {
      notify('疑点已记住', '没有判定谁说谎；两条版本与来源已写入情报台账。')
    }
  }

  const handleRememberLedger = () => {
    if (game.rememberLedger(selectedLedger) === 'ok') {
      notify('账目疑点已并置', '只记录流转差异，不自动给主簿或粮商定责。')
    }
  }

  const handleReportLedger = (choice: LedgerReportChoice) => {
    const label = choice === 'book' ? '账面领出 4,500 两' : '河工实收 4,200 两'
    return routeCommandFeedback(
      game.reportLedger(choice),
      reason => notify('报部未提交', refusalFeedback(reason).body),
      () => notify('报部已入卷', `${label}；差额三百两仍记差额，不改证据真相。`),
    )
  }

  const handleAsk = () => {
    const result = game.askPerson(selectedPerson.id)
    if (result === 'repeated') {
      notify('重复口供 · 0 费', '没有新信息或承诺，本时段不推进。')
      return
    }
    notify(`已取得 ${selectedPerson.claimId}`, `${selectedPerson.role}的说法已入情报台账，状态仍为「存疑」。`)
  }

  const handleAudit = () => {
    if (game.audit() === 'repeated') {
      notify('旧册已细查', '重复阅读不耗时；可回账房并置借领状。')
      return
    }
    notify('发现 E-002 · 主簿借领状', '记录为“垫付上年夫役工食”；主簿已知你在查旧册。')
  }

  const handleProbe = () => {
    if (game.probe() === 'repeated') {
      notify('探挖记录已读 · 0 费', '闸底淘空三尺；十日内只能抢护，拆修须汛后另案。')
      return
    }
    notify('亲勘取得 E-007', '闸底淘空三尺。当前十日窗口只能抢护，不能完成拆修。')
  }

  const openPlan = () => {
    game.markPlanPreview()
    setOverlay('plan')
  }

  const handleConfirmPlan: Parameters<typeof PlanDrawer>[0]['onConfirm'] = planInput => {
    if (!game.confirmPlan(planInput)) return
    setOverlay('signing')
  }

  const finishSigning = () => {
    setOverlay(null)
    changeScene('river')
    setActiveSection('affairs')
    notify('抢护已发起 · 并非已完成', `${state.plan?.detail ?? ''}。任务进入异步执行，发起占用本时段。`)
  }

  const handleBanquet = (choice: 'attend' | 'delegate' | 'audit') => {
    game.chooseBanquet(choice)
    setOverlay('summary')
  }

  const handleOfficial = (id: OfficialActionId) => {
    const messages: Record<OfficialActionId, [string, string]> = {
      endorse: ['批语已发回县里', '「查」字入卷 书办先自乱 不耗时段'],
      commissioner: ['委员覆勘已发起', '得勘报 E-008 事务转入「验」 闸底定性有据'],
      files: ['调卷传询已发', '得旧修造册 E-004 书办口径已录'],
      citation: ['考语已拟入册', '措辞只据本局实迹 日后会被人翻出'],
      impeach: ['揭参已封发', '清名与刻名并至 县里再无回旋'],
      suppress: ['来文已压下', '幕友已经看见 把柄留在人手里'],
    }
    const result = game.runOfficialAction(id)
    if (!routeCommandFeedback(
      result,
      reason => {
        const feedback = refusalFeedback(reason)
        notify(feedback.title, feedback.body)
      },
      () => notify(...messages[id]),
    )) return
  }

  const advanceToNextDay = (fromChapter: boolean) => routeCommandFeedback(
    game.continueNextDay(),
    reason => notify('次日未推进', refusalFeedback(reason).body),
    () => {
      setDaybreak(true)
      setOverlay(null)
      setActiveSection(fromChapter ? 'affairs' : 'today')
      changeScene('county')
      notify(fromChapter ? '第十一日 · 汛后' : '次日 · 晨', fromChapter ? '第一章已结：题销、考语与河工善后进入下一日。' : '世界已推进：委托、旧欠与人情会按各自日程继续变化。')
    },
  )

  const handleNextDay = () => { advanceToNextDay(false) }
  const handleChapterAdvance = () => advanceToNextDay(true)

  const closeAftermath = () => routeCommandFeedback(
    game.closeAftermath(),
    reason => notify('善后未办结', refusalFeedback(reason).body),
    () => notify('汛后善后已办结', '题销、考语与河工长尾已归档；第一章收束。'),
  )

  const openPerson = (id: string, peopleOrigin?: 'roster' | 'network' | 'collection') => {
    if (peopleOrigin) {
      const personName = people.find(person => person.id === id)?.name ?? '人物'
      const detail = peopleOrigin === 'network'
        ? `人情谱 · 关系谱 · ${personName}`
        : peopleOrigin === 'collection'
          ? `图鉴 · ${personName}`
          : `名册 · ${personName}`
      setReturnSpot({
        ...captureSpot('人情', detail),
        focusSelector: peopleOrigin === 'network' ? `.network-node[data-person-id="${id}"]` : undefined,
      })
    }
    setSelectedPersonId(id)
    setPersonArchive(null)
    setOverlay('person')
  }

  const openAtlas = (view: AtlasView = 'map', streetId?: StreetStationId) => {
    const location = streetId ? streetStationOf(streetId)?.cityLocationId ?? 'street' : 'county'
    setAtlasEntry({ view, location, streetId })
    setOverlay('atlas')
  }

  const openLifeDestination = (space: 'gift' | 'home' | 'street', streetId: StreetStationId = 'tea') => {
    if (space === 'street') recordPlace('street')
    else if (space === 'home') recordPlace('home')
    setLifeDestination(current => ({ space, streetId, version: current.version + 1 }))
    setOverlay(null)
    setActiveSection('life')
  }

  // FE-092：三向对读只跳到既有表面；FE-093：同源批阅签只回上次批阅组。
  const readAcrossJump = (target: ReadAcrossTarget) => {
    const sourceLabel = overlay === 'intelligence' ? '情报台账' : activeSection === 'ledger' ? '账房' : activeSection === 'life' ? '生活 · 礼簿' : null
    const targetLabel = target === 'ledger' ? '账房三数' : target === 'intel' ? '情报台账' : '礼簿'
    if (sourceLabel) setReturnSpot({ ...captureSpot(sourceLabel, `三向对读 · ${targetLabel}`), parent: returnSpot })
    if (target === 'ledger') { setOverlay(null); setActiveSection('ledger'); focusOn('ledger-three') }
    else if (target === 'intel') { setOverlay('intelligence'); focusOn('intel-drawer') }
    else { openLifeDestination('gift'); focusOn('gift-sheet') }
  }
  // FE-097：只记「从哪个表面、在哪个场所点开批阅尺」，会话内、刷新即散；回那处只换界面焦点。
  const reviewTrail = useReviewTrail()
  const currentOrigin = reviewTrail.length ? reviewTrail[reviewTrail.length - 1].origin : null
  const reviewMarks = reviewTrail.map(stop => stop.place)
  const currentPlace: PlaceId = activeSection === 'life' && lifeDestination.space === 'street' ? 'street'
    : activeSection === 'life' && lifeDestination.space === 'home' ? 'home'
      : scene
  const openDocumentAt = (focus: string, origin: ReviewOrigin = 'desk') => {
    reviewOriginScroll.current[origin] = scrollRootOf()?.scrollTop ?? 0
    recordReviewOrigin(origin, currentPlace)
    openDocument('original', focus)
    focusOn('document-original')
  }
  const backToReviewOrigin = () => {
    const origin = lastReviewOrigin()
    if (origin === 'ledger') { setOverlay(null); setActiveSection('ledger'); focusOn('ledger-three'); holdReturnFocus(['.ledger-section .last-review-chip'], true) }
    else if (origin === 'intel') { setIntelInitialFocus('.intel-review-row .last-review-chip'); setOverlay('intelligence'); holdReturnFocus(['.intelligence-drawer .last-review-chip'], true) }
    else if (origin === 'epilogue') { setOverlay('epilogue'); holdReturnFocus(['.career-record .last-review-chip'], true) }
    else { setOverlay(null); setActiveSection('today') }
    if (origin) {
      restoreScrollTo(reviewOriginScroll.current[origin] ?? 0)
      echoArrived(originLabels[origin])
    }
  }
  // FE-100：合卷索引只回既有三处表面，不新开入口、不携带业务状态、不记批阅来处。
  const openFolio = (key: FolioKey) => {
    const currentFolio: FolioKey | null = overlay === 'document' ? 'document' : overlay === 'epilogue' ? 'epilogue' : activeSection === 'ledger' ? 'ledger' : null
    if (currentFolio && currentFolio !== key) {
      setReturnSpot({ ...captureSpot(folioSpecs[currentFolio].label, `合卷索引 · ${folioSpecs[key].label}`), parent: returnSpot })
    }
    if (key === 'epilogue') setOverlay('epilogue')
    else if (key === 'document') { openDocument('original'); focusOn('document-original') }
    else { setOverlay(null); setActiveSection('ledger'); focusOn('ledger-three') }
  }
  const epilogueOrder = ['citation', 'deeds', 'reckoning', 'legacy']
  const epiloguePage = Math.max(1, epilogueOrder.indexOf(readView('epilogue-tab', 'citation')) + 1)
  // FE-094：风闻行迹只回既有街市 / 情报两处，不打开章末。
  const openRumorTarget = (target: 'street' | 'intel') => {
    const sourceLabel = overlay === 'desk' || (!overlay && activeSection === 'today') ? '今日案头'
      : overlay === 'intelligence' ? '情报台账'
        : overlay === 'epilogue' ? '章末四页' : null
    if (sourceLabel) {
      const spot = { ...captureSpot(sourceLabel, target === 'street' ? '风闻行迹 · 茶楼' : '风闻行迹 · 情报听说'), focusSelector: !overlay && activeSection === 'today' ? '.today-aside .rumor-chip' : undefined }
      setReturnSpot({ ...spot, parent: returnSpot })
    }
    if (target === 'intel') { setOverlay('intelligence'); focusOn('intel-drawer') }
    else openLifeDestination('street', 'tea')
  }
  // FE-095：今日动线只回既有场所；不耗时段、不改场景判定。
  const openPlace = (id: PlaceId) => {
    const spec = placeSpecs[id]
    if (spec.kind === 'scene') { setOverlay(null); setActiveSection('today'); changeScene(id as SceneId) }
    else if (spec.kind === 'street') openLifeDestination('street', 'tea')
    else if (spec.kind === 'home') openLifeDestination('home')
    else {
      const sceneId = id as LocationSceneId
      recordPlace(id)
      setLocationScene(sceneId)
      if (sceneId === 'ferry') setLocationAnchor('boat')
      else if (sceneId === 'station') setLocationAnchor('register')
      else if (sceneId === 'town') setSettlementAnchor('market')
      else setSettlementAnchor('ancestral')
      setAtlasEntry({ view: 'map', location: 'county', node: id })
      setOverlay('location')
    }
  }
  useEffect(() => { if (!overlay && activeSection === 'today') recordPlace(scene) }, [overlay, activeSection, scene])

  const openRule = (clauseId?: string) => {
    setRuleFocus(clauseId)
    setReturnSpot(overlay ? { ...captureSpot(overlayLabels[overlay] ?? sectionLabels[activeSection], `则例 · ${clauseId ?? '查阅'}`), parent: returnSpot } : null)
    setOverlay('rule')
  }

  const openCausality = () => setOverlay('causality')
  const openEpilogueCausality = () => {
    setReturnSpot(captureSpot('章末四页', '因果纸 · 得失与回查'))
    setOverlay('causality')
  }
  const openGoal = (focusSelector = '.goal-seal') => {
    const label = activeSection === 'today' ? sceneName : sectionLabels[activeSection]
    const spot = { ...captureSpot(label, '志向纸 · 改写'), focusSelector }
    setReturnSpot(overlay ? { ...spot, parent: returnSpot } : spot)
    setOverlay('goal')
  }
  const openDebt = () => {
    setDebtFocusId(null)
    setReturnSpot(captureSpot('人情', '名册 · 债与把柄'))
    setOverlay('debt')
  }
  const openBrief = () => {
    setReturnSpot(overlay ? { ...captureSpot(overlayLabels[overlay] ?? sectionLabels[activeSection], '文书三体 · 拟稿'), parent: returnSpot } : null)
    setOverlay('brief')
  }
  // FE-064：从人情谱点开同一人的名目，只定位纸片，不改债务与接触。
  const openDebtFor = (id: string) => {
    const person = people.find(item => item.id === id)
    setDebtFocusId(id)
    setReturnSpot(captureSpot('人情谱', `${person?.name ?? '人物'} · 名目`))
    setOverlay('debt')
  }
  const locatePeopleNetwork = (id?: string) => {
    setOverlay(null)
    setActiveSection('people')
    setPeopleRequest(current => ({ id, view: 'network', version: (current?.version ?? 0) + 1 }))
    focusOn('people-network')
  }
  // FE-082：回跳只认「来处的滚轴」——叠层里第一个真正能滚的纸卷，退到案情区则认工作区；找不到就记 0。
  const scrollRootOf = () => {
    const overlayRoot = document.querySelector<HTMLElement>('.overlay-backdrop')
    const scope = overlayRoot ?? document.querySelector<HTMLElement>('.workspace')
    if (scope) {
      const nodes = [scope, ...Array.from(scope.querySelectorAll<HTMLElement>('*'))]
      for (const node of nodes) {
        if (node.scrollHeight - node.clientHeight <= 4) continue
        const overflowY = window.getComputedStyle(node).overflowY
        if (overflowY === 'auto' || overflowY === 'scroll') return node
      }
    }
    const doc = document.scrollingElement as HTMLElement | null
    return doc && doc.scrollHeight - doc.clientHeight > 4 ? doc : null
  }
  const captureSpot = (label: string, detail: string, scrollSelector?: string) => ({ label, detail, overlay, section: activeSection, scrollTop: (scrollSelector ? document.querySelector<HTMLElement>(scrollSelector) : scrollRootOf())?.scrollTop ?? 0, filter: overlay === 'intelligence' ? intelFilter : undefined })
  const restoreScrollTo = (top: number, selector?: string, delay = 70) => {
    if (!top) return
    const start = performance.now()
    let lastLayout = ''
    let lastLayoutChange = performance.now()
    let reachedSince: number | null = null
    // FE-177：锚定焦点所在叠层实例的内层滚动容器，避免 querySelector 首/末匹配命中退场中的旧板。
    const resolveRoot = () => {
      if (!selector) return scrollRootOf()
      const active = document.activeElement
      if (active instanceof HTMLElement) {
        const dialog = active.closest<HTMLElement>('[role="dialog"]')
        const innerSelector = selector.slice(selector.lastIndexOf(' ') + 1)
        const inner = dialog?.querySelector<HTMLElement>(innerSelector)
        if (inner) return inner
      }
      const all = document.querySelectorAll<HTMLElement>(selector)
      return all[all.length - 1] ?? null
    }
    const step = () => {
      const root = resolveRoot()
      if (root) {
        // FE-177：恢复期禁用滚动锚定并保持禁用——内容重排不得把已落位的 scrollTop 推走。
        root.style.overflowAnchor = 'none'
        root.dataset.scrollRestored = 'pending'
        // 动画/重排窗口内持续持位，对抗焦点滚动与内容增高造成的漂移。
        root.scrollTop = top
        // 布局签名＝内容高×容器高：晚期布局长高会钳制 scrollTop，须两者都稳定才释放。
        const layout = `${root.scrollHeight}x${root.clientHeight}`
        if (layout !== lastLayout) { lastLayout = layout; lastLayoutChange = performance.now(); reachedSince = null }
        if (Math.abs(root.scrollTop - top) <= 2) { if (reachedSince === null) reachedSince = performance.now() } else reachedSince = null
        // 布局稳定且目标持位连续稳定后才发就绪信号，释放持位（对抗晚期重排/布局漂移）。
        if (performance.now() - lastLayoutChange > 1000 && reachedSince !== null && performance.now() - reachedSince > 500) {
          root.dataset.scrollRestored = 'done'
          return
        }
      }
      if (performance.now() - start < 8000) requestAnimationFrame(step)
      else if (root) root.dataset.scrollRestored = 'timeout'
    }
    window.setTimeout(() => requestAnimationFrame(step), delay)
  }
  const echoArrived = (detail: string) => {
    setArrivedSpot(detail)
    if (arrivedTimer.current) window.clearTimeout(arrivedTimer.current)
    arrivedTimer.current = window.setTimeout(() => setArrivedSpot(null), 1200)
  }
  // FE-176/177：回跳焦点持位——快速回跳时 AnimatePresence 可能复用未卸完旧实例（不重挂），
  // 挂载持位不重跑；故回跳本身驱动焦点归位（取进入实例），落点收敛即停，不拽后续巡览。
  const holdReturnFocus = (selectors: string[], force = false) => {
    const start = performance.now()
    let settled: number | null = null
    let targetPriority = -1
    const step = () => {
      let target: HTMLElement | undefined
      for (let selectorIndex = 0; selectorIndex < selectors.length; selectorIndex += 1) {
        const all = document.querySelectorAll<HTMLElement>(selectors[selectorIndex])
        for (let index = all.length - 1; index >= 0; index -= 1) {
          const candidate = all[index]
          if (candidate.getClientRects().length > 0 && !candidate.hasAttribute('disabled')) { target = candidate; break }
        }
        if (target) { targetPriority = selectorIndex; break }
      }
      if (target) {
        const dialog = target.closest('[role="dialog"]')
        const overlayVisible = !dialog && Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')).some(item => item.getClientRects().length > 0 && getComputedStyle(item).visibility !== 'hidden' && getComputedStyle(item).display !== 'none')
        if (overlayVisible) {
          if (performance.now() - start < 8000) requestAnimationFrame(step)
          return
        }
        if (document.activeElement === target) {
          if (settled === null) settled = performance.now()
          if (targetPriority === 0 && performance.now() - settled > 150) return
        } else if (dialog && dialog.contains(document.activeElement) && !force) {
          return
        } else {
          target.focus({ preventScroll: true })
          settled = null
        }
      }
      if (performance.now() - start < 8000) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }
  const returnToSpot = (spot: ReturnSpot | null) => {
    if (!spot) return
    setReturnSpot(spot.parent ?? null)
    // FE-177：evidenceFocus 不被异源返回清除，后续证据回跳仍保原来源展开态。
    if (spot.overlay === 'intelligence' && spot.filter) setIntelFilter(spot.filter)
    setOverlay(spot.overlay)
    if (spot.formalEntry === 'goal' && !spot.overlay && !prologueDone) setPrologueDone(false)
    setActiveSection(spot.section)
    // FE-176/177：焦点由叠层挂载就绪信号自行接管（当前筛选项/原证据钉），App 不再延时抢焦形成竞态。
    if (spot.overlay === 'intelligence') {
      holdReturnFocus(['.intelligence-drawer .knowledge-legend button[aria-pressed="true"]'])
      restoreScrollTo(spot.scrollTop, '.intelligence-drawer .drawer-scroll', 300)
    } else if (spot.overlay === 'evidence') {
      holdReturnFocus(evidenceFocus ? [`.evidence-board [data-chain-id="${evidenceFocus}"] .chain-card`, '.evidence-board .evidence-head button[aria-label="收起并置"]'] : ['.evidence-board .evidence-head button[aria-label="收起并置"]'])
      restoreScrollTo(spot.scrollTop, '.evidence-board .evidence-scroll', 300)
    } else if (spot.overlay === 'debt') {
      if (spot.debtFocusId) setDebtFocusId(spot.debtFocusId)
      holdReturnFocus(spot.debtFocusId ? [`.debt-entry[data-person-id="${spot.debtFocusId}"] footer button`] : ['.debt-head .icon-button'], true)
      restoreScrollTo(spot.scrollTop, '.debt-body', 300)
    } else if (spot.overlay === 'desk') {
      holdReturnFocus([...(spot.focusSelector ? [spot.focusSelector] : []), '.desk-drawer .rumor-chip'], true)
      restoreScrollTo(spot.scrollTop, '.desk-drawer .drawer-scroll', 300)
    } else if (spot.overlay === 'goal' || (spot.formalEntry === 'goal' && !spot.overlay)) {
      holdReturnFocus([
        ...(spot.focusSelector ? [spot.focusSelector] : []),
        '[data-formal-entry="prologue"]',
        '.prologue-return-slip',
      ], true)
      restoreScrollTo(spot.scrollTop, '.prologue-paper', 300)
    } else if (!spot.overlay && spot.section === 'ledger') {
      holdReturnFocus(['.money-ledger-strip .money-number'], true)
      restoreScrollTo(spot.scrollTop)
    } else if (!spot.overlay && spot.section === 'life') {
      holdReturnFocus(['#life-tab-gift'], true)
      restoreScrollTo(spot.scrollTop)
    } else if (!spot.overlay && spot.section === 'people') {
      holdReturnFocus([
        ...(spot.focusSelector ? [spot.focusSelector] : []),
        '.network-node[aria-pressed="true"]',
        '.people-view-tabs button[aria-selected="true"]',
        '.people-debt-button',
      ], true)
      restoreScrollTo(spot.scrollTop)
    } else if (spot.overlay === 'person') {
      holdReturnFocus(['.archive-title', '.person-drawer .archive-entry'], true)
      restoreScrollTo(spot.scrollTop)
    } else if (spot.overlay === 'plan') {
      holdReturnFocus(['.plan-drawer .choice-list button[aria-pressed="true"]', '.plan-drawer .drawer-header .icon-button'], true)
      restoreScrollTo(spot.scrollTop)
    } else if (spot.overlay === 'document') {
      holdReturnFocus(['.document-sheet .document-tabs button[aria-selected="true"]', '.document-sheet .document-head-actions .document-close'], true)
      restoreScrollTo(spot.scrollTop)
    } else if (spot.overlay === 'brief') {
      holdReturnFocus(['.brief-folio .brief-tabs button[aria-selected="true"]', '.brief-folio .brief-head .icon-button'], true)
      restoreScrollTo(spot.scrollTop)
    } else if (spot.overlay === 'power') {
      holdReturnFocus(['.pw-folio .pw-seat-tabs button[aria-selected="true"]'], true)
      restoreScrollTo(spot.scrollTop)
    } else if (spot.overlay === 'profile') {
      holdReturnFocus(['.profile-folio .profile-anchors button[aria-current="true"]', '.profile-folio .profile-head .icon-button'], true)
      restoreScrollTo(spot.scrollTop)
    } else if (spot.overlay === 'epilogue') {
      holdReturnFocus(['.career-record .career-tabs button[aria-selected="true"]'])
      restoreScrollTo(spot.scrollTop)
    } else if (spot.overlay === 'location') {
      holdReturnFocus(['.location-scene [data-location-anchor][aria-pressed="true"]', '.settlement-scene [data-settlement-anchor][aria-pressed="true"]', '.location-scene .location-head .icon-button', '.settlement-scene .location-head .icon-button'], true)
      restoreScrollTo(spot.scrollTop)
    } else if (spot.overlay === 'atlas') {
      holdReturnFocus(['.atlas-drawer .atlas-view-tabs button[aria-selected="true"]', '.atlas-drawer .atlas-head .icon-button'], true)
      restoreScrollTo(spot.scrollTop)
    } else if (spot.formalEntry && !spot.overlay && spot.section === 'affairs') {
      holdReturnFocus([
        ...(spot.focusSelector ? [spot.focusSelector] : []),
        spot.detail === '科举与候补' ? '[data-formal-exam]' : spot.detail === '文书下一步' ? '[data-formal-documents]' : '[data-formal-thread]',
        '[data-formal-documents]',
      ], true)
      restoreScrollTo(spot.scrollTop)
    } else if (spot.formalEntry && !spot.overlay && spot.section === 'today') {
      holdReturnFocus([...(spot.focusSelector ? [spot.focusSelector] : []), '.today-aside .formal-world-strip button'], true)
      restoreScrollTo(spot.scrollTop)
    } else if (spot.focusSelector) {
      holdReturnFocus([spot.focusSelector], true)
      restoreScrollTo(spot.scrollTop)
    } else {
      restoreScrollTo(spot.scrollTop)
    }
    echoArrived(spot.detail || '原处')
  }
  useEffect(() => () => { if (arrivedTimer.current) window.clearTimeout(arrivedTimer.current) }, [])

  // FE-065：事件卡与十日世界时钟互跳，只换查验日，不动日程与事件。
  // FE-072：从章末回查既有纸片，只换表面与焦点，不推进时段、不写存档。
  const locateFromEpilogue = (kind: LocateKind) => {
    setReturnSpot(captureSpot('章末四页', epilogueDetails[kind]))
    if (kind === 'document') { openDocument('original'); focusOn('document-original') }
    else if (kind === 'evidence') { setOverlay('evidence'); focusOn('evidence-chain') }
    else if (kind === 'affairs') { setOverlay(null); setActiveSection('affairs'); focusOn('affairs-clock') }
    else if (kind === 'review') { setOverlay('review'); focusOn('review-actions') }
    else if (kind === 'gift') { openLifeDestination('gift'); focusOn('gift-sheet') }
    else if (kind === 'intel') { setOverlay('intelligence'); focusOn('intel-drawer') }
    else if (kind === 'ledger') { setOverlay(null); setActiveSection('ledger'); focusOn('ledger-three') }
    else setOverlay('causality')
  }
  // FE-074：三行日志只回查既有纸片，不推进时段、不写存档。
  const locateFromLog = (kind: 'affairs' | 'document' | 'intel') => {
    setReturnSpot(captureSpot('三行日志', logDetails[kind]))
    setOverlay(null)
    if (kind === 'affairs') { setActiveSection('affairs'); focusOn('affairs-clock') }
    else if (kind === 'document') { openDocument('original'); focusOn('document-original') }
    else { setOverlay('intelligence'); focusOn('intel-drawer') }
  }
  const locateWorldDay = (day: number) => {
    setReturnSpot(captureSpot('世界事件卡', `第${dayNames[day - 1]}日 · 十日时钟`))
    setOverlay(null)
    setActiveSection('affairs')
    setClockRequest(current => ({ day, version: (current?.version ?? 0) + 1 }))
    focusOn('world-clock')
  }

  // C-70 可做纸签：只分发到既有场景热点动作，不新增动作、不改任何既有回调。
  const handlePresenceThing = (label: string) => {
    if (label.includes('呈文')) { openDocument('original'); focusOn('document-original') }
    else if (label.includes('旧账册') || label.includes('料场')) { setActiveSection('ledger'); focusOn('ledger-three') }
    else if (label.includes('印匣') || label.includes('险工牌')) openPlan()
    else if (label.includes('请帖')) setOverlay('banquet')
    else if (label.includes('渗水')) handleProbe()
    else if (label.includes('堡夫棚')) openPerson('foreman')
    else if (label.includes('志向印')) openGoal('.scene-hotspot[data-sound="goal:open"]')
    else if (label.includes('灯下旧册')) handleAudit()
  }

  // FE-145：接谈纸正式问一回走既有 askPerson；toast 按当下公开度分众（当众 / 独对），不记原话、不写回声。
  const handlePresenceAsk = (personId: string) => {
    const person = people.find(item => item.id === personId)
    if (!person) return
    const company = presentPeopleOf(state, scene, period).filter(item => item.person.id !== personId).length + ambientPeopleOf(state, scene, period).count > 0
    const result = game.askPerson(personId)
    if (result === 'missing') return
    if (result === 'repeated') { notify('重复口供 · 0 费', '没有新信息或承诺，本时段不推进。'); return }
    notify(`已取得 ${person.claimId} · ${company ? '当众' : '独对'}`, company ? '在场者都听见了；台账只记「问过」，不记原话。' : '只在此室；台账只记「问过」。')
  }

  // FE-233：已问接谈纸「从情报台账查」直达该人物说法卡；接谈纸不是 overlay，回签即关抽屉、接谈纸保留，不写存档/事件。
  const openIntelFromParley = (personId: string) => {
    const person = people.find(item => item.id === personId)
    if (!person?.claimId) return
    setReturnSpot(captureSpot('接谈', `${person.name} · ${person.claimId} 说法回查`))
    setIntelInitialFocus(`.claim-card[data-claim-id="${person.claimId}"]`)
    setIntelFilter('存疑')
    setOverlay('intelligence')
  }

  const goScene = (next: SceneId) => {
    setOverlay(null)
    setActiveSection('today')
    changeScene(next)
  }

  // 权界纸只作原入口索引：耗时动作一律回原场景/原工作面，不在这里代执行。
  const powerHandlers = {
    document: () => { openDocument('original'); focusOn('document-original') },
    plan: () => openPlan(),
    ledger: () => { setOverlay(null); setActiveSection('ledger'); focusOn('ledger-three') },
    review: () => { setOverlay('review'); focusOn('review-actions') },
    evidence: () => setOverlay('evidence'),
    intel: () => setOverlay('intelligence'),
    banquet: () => setOverlay('banquet'),
    epilogue: () => setOverlay('epilogue'),
    atlas: () => openAtlas('map'),
    life: () => { openLifeDestination('gift'); focusOn('gift-sheet') },
    'scene:county': () => goScene('county'),
    'scene:river': () => goScene('river'),
    'scene:study': () => goScene('study'),
    'person:expert': () => openPerson('expert'),
    'person:xiancheng': () => openPerson('xiancheng'),
    'person:zhubu': () => openPerson('zhubu'),
    'person:liangshang': () => openPerson('liangshang'),
    'person:gentry': () => openPerson('gentry'),
    'person:foreman': () => openPerson('foreman'),
  } satisfies PowerHandlers
  const powerOverlayHandlers = Object.fromEntries(
    Object.entries(powerHandlers).map(([key, run]) => [key, () => {
      setReturnSpot({ ...captureSpot('权界纸', powerHandlerLabels[key as PowerHandler]), parent: returnSpot })
      run()
    }]),
  ) as PowerHandlers

  // FE-157：候墨运行时。生成事件不入存档结构，只借既有 handledEvents 记「已决」。
  const officialAvailable = officialAvailableOf(state)
  const narrator = useNarrator({ state, scene, period, officialAvailable })
  const [narrationIntent, setNarrationIntent] = useState<NarrationIntent>('旁白')
  const resolvingEventOption = useRef(false)
  const generatedEvent = narrator.run.event
  // 正式世界事件优先；只在没有任何 pendingEvent 时展示本轮新生成事件。
  const currentEvent: WorldEvent | GeneratedEvent | null = worldEvents.find(e => e.id === state.pendingEvent)
    ?? (state.pendingEvent ? findGeneratedEvent(state.pendingEvent) : generatedEvent)

  const openNarration = () => {
    narrator.dismiss()
    setOverlay('world')
  }

  const generatedNotes = generatedEvent
    ? Object.fromEntries(generatedEvent.options.map(option => [option.id, effectById(option.effect)?.hint ?? '']))
    : undefined

  const chooseEventOption = async (optionId: string) => {
    if (!currentEvent || resolvingEventOption.current) return
    resolvingEventOption.current = true
    const selectedEvent = currentEvent
    const isGenerated = 'origin' in selectedEvent
    try {
      const result = isGenerated
        ? await game.resolveGeneratedEvent(selectedEvent as GeneratedEvent, optionId)
        : game.resolveWorldOption(selectedEvent.id, optionId)
      if (!routeCommandFeedback(
        result,
        reason => notify('事件未结算', refusalFeedback(reason).body),
        () => undefined,
      )) return
      if (isGenerated) narrator.dismiss()
      setOverlay(null)
      notify('事已记下', `${selectedEvent.title} · 选择已入卷 世界继续按日程走`)
    } catch {
      notify('事件未结算', '候选验证未能完成，世界状态未改变；可稍后重新选择。')
    } finally {
      resolvingEventOption.current = false
    }
  }

  const openFormalWorld = (target?: FormalWorldReturnTarget) => {
    const entry: FormalEntryOrigin = overlay === 'goal' || !prologueDone
      ? 'goal'
      : overlay === 'desk' ? 'desk'
        : !overlay && activeSection === 'affairs' ? 'affairs'
          : !overlay && activeSection === 'today' ? 'today' : 'other'
    const origin = entry === 'goal'
      ? { label: '立志纸', detail: 'P7b 正式开局' }
      : entry === 'desk'
        ? { label: '掌上案头', detail: '正式世界卷' }
        : entry === 'affairs'
          ? { label: '事务盘', detail: target?.kind === 'exam' ? '科举与候补' : target?.kind === 'document' ? '文书下一步' : '正式世界卷' }
          : { label: sectionLabels[activeSection], detail: '正式开局卷' }
    const activeEntry = document.activeElement instanceof HTMLElement
      ? document.activeElement.closest<HTMLElement>('[data-formal-entry]')?.dataset.formalEntry
      : undefined
    const spot = {
      ...captureSpot(origin.label, origin.detail),
      formalEntry: entry,
      focusSelector: activeEntry ? `[data-formal-entry="${activeEntry}"]` : undefined,
    }
    setFormalWorldReturnTarget(target ?? null)
    // 立志纸可能还带着进入它之前的来源；返回立志纸后仍可继续回原来的工作面。
    setReturnSpot(entry === 'goal' && returnSpot ? { ...spot, parent: returnSpot } : spot)
    setOverlay('opening')
  }

  const todayAsideProps = {
    day: state.day,
    onOpenDoc: () => openDocument('original'),
    onOpenPlan: openPlan,
    onOpenBanquet: () => setOverlay('banquet'),
    onOpenAffairs: () => { setActiveSection('affairs'); focusOn('affairs-clock') },
    onOpenReview: () => setOverlay('review'),
    pendingEventTitle: currentEvent?.title ?? null,
    onOpenWorld: () => setOverlay('world'),
    reviewAvailable: officialAvailableOf(state),
    reviewPending: state.officialActions.length === 0,
    cluesCount: state.clues.length,
    taskStarted,
    period,
    log: state.log,
    state,
    worldTicks: game.worldTicks,
    nextAutonomyLod: game.nextAutonomyLod,
    onNextAutonomyLodChange: game.setNextAutonomyLod,
    scene,
    handlers: powerHandlers,
    onOpenPower: () => setOverlay('power'),
    onOpenCausality: openCausality,
    onLocateWorldDay: locateWorldDay,
    onLocateLog: locateFromLog,
    guideOpen,
    onGuideDismiss: dismissGuide,
    onGuidePoint: pointGuide,
    onGuideReplay: replayGuide,
    recentSpots: recentForDesk,
    onRecentJump: jumpRecent,
    onOpenRumor: openRumorTarget,
    onOpenPlace: openPlace,
    epiloguePage,
    onOpenEpiloguePage: () => setOverlay('epilogue'),
    reviewOrigin: currentOrigin ?? undefined,
    onBackReviewOrigin: backToReviewOrigin,
    reviewMarks,
    onOpenFolio: openFolio,
    onAwaitInk: openNarration,
    narrativeReady: narrator.ready,
    narrativeEnabled: narrator.enabled,
    formalWorld,
    onOpenFormalWorld: openFormalWorld,
  }

  useEffect(() => {
    if (state.pendingEvent) setOverlay('world')
  }, [state.pendingEvent])

  const activeNav = overlay === 'document' ? 'cases' : activeSection
  const sceneName = scene === 'county' ? '县衙 · 签押房' : scene === 'river' ? '东堤 · 旧闸险工' : '县衙 · 夜书房'
  const sceneWeather = scene === 'study'
    ? period === '夜' ? '一灯 / 静' : '夜书房 / 静'
    : scene === 'river'
      ? state.day >= 9 ? '洪峰 / 已过境' : state.day >= 8 ? '上游暴雨 / 水涨' : '东风 / 初勘'
      : `${period === '晨' ? '薄光' : period === '午' ? '平光' : period === '暮' ? '长影' : '黛色'} / ${period === '夜' ? '静' : '晴'}`
  // FE-079：场景热点键盘巡览。只换焦点，不触发动作；Enter / Space 仍是原按钮行为。
  const scenePanelRef = useRef<HTMLElement | null>(null)
  const handleHotspotKey = (event: React.KeyboardEvent<HTMLElement>) => {
    const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End']
    if (!keys.includes(event.key)) return
    const items = Array.from(scenePanelRef.current?.querySelectorAll<HTMLButtonElement>('.scene-hotspot') ?? [])
    if (items.length < 2) return
    const index = items.indexOf(document.activeElement as HTMLButtonElement)
    if (index < 0) return
    event.preventDefault()
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + step + items.length) % items.length
    items[next].focus()
  }
  const sceneVariants = {
    enter: (direction: number) => ({ opacity: 0, x: reduceMotion ? 0 : direction * 42, scale: reduceMotion ? 1 : 1.012 }),
    center: { opacity: 1, x: 0, scale: 1 },
    exit: (direction: number) => ({ opacity: 0, x: reduceMotion ? 0 : direction * -30, scale: reduceMotion ? 1 : .992 }),
  }

  return (
    <MotionConfig reducedMotion={readPrefs.motion === 'reduce' ? 'always' : 'user'}>
    <FocusContext.Provider value={focusApi}>
    <RuleBookContext.Provider value={{ openRule }}>
    <div className="app-shell" data-period={period} data-day={state.day}>
      <FocusBridge />
      <ReadingRibbon watch={`${activeSection}|${overlay ?? ''}|${docMode}`} />
      <PeriodLight period={period} />
      <nav className="main-nav" aria-label="主要导航" data-focus-id="main-nav">
        <button className="nav-brand" onClick={() => openGoal('.nav-brand')} aria-label="查看志向"><span>观</span><small>远</small></button>
        <div className="nav-items">{navItems.map(item => <button key={item.id} className={activeNav === item.id ? 'active' : ''} onClick={() => navigate(item.id)} aria-current={activeNav === item.id ? 'page' : undefined}>{activeNav === item.id && <motion.span className="nav-active-ink" layoutId="nav-active-ink" transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 36 }} aria-hidden="true" />}<item.icon size={20} strokeWidth={1.6} /><span>{item.label}</span>{item.id === 'cases' && <i className="nav-notice" />}{item.id === 'affairs' && taskStarted && <i className="nav-notice is-live" />}{item.id === 'people' && state.asked.length > 0 && <em>{state.asked.length}</em>}</button>)}</div>
        <button className="nav-intel" onClick={() => { setOverlay('intelligence'); focusOn('intel-drawer') }} aria-label="打开情报台账"><BookMarked size={20} /><span>情报</span>{state.clues.length > 0 && <em>{state.clues.length}</em>}</button>
        <button className="nav-profile" onClick={() => { setReturnSpot(null); setOverlay('profile') }} aria-label="打开自我履历"><UserRound size={20} strokeWidth={1.6} /><span>自</span></button>
      </nav>

      <main className="main-shell">
        <header className="top-hud">
          <div className="date-block" aria-live="polite"><AnimatePresence mode="wait" initial={false}><motion.span key={state.day} initial={{ opacity: 0, y: reduceMotion ? 0 : 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduceMotion ? 0 : -5 }} transition={{ duration: reduceMotion ? 0 : .18 }}>第{dayNames[state.day - 1]}日</motion.span></AnimatePresence><small>{previewFixtureLabel()}</small></div>
          <div className="period-track" data-focus-id="period-track" aria-label={`当前时段：${period}`}>{periods.map((item, index) => <div key={item} className={`${index === state.periodIndex ? 'active' : ''} ${index < state.periodIndex ? 'passed' : ''}`}><span><b>{item}</b>{index === state.periodIndex && <motion.i className="period-active-ink" layoutId="period-active-ink" transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }} aria-hidden="true" />}</span><i />{index === state.periodIndex && <small>当前时段</small>}</div>)}</div>
          <div className="flood-deadline"><Waves size={17} /><div><span>汛期</span><small>洪峰第 9 日</small></div><b><AnimatedNumber value={Math.max(0, 9 - state.day)} /><small>日</small></b></div>
          <div className="hud-actions"><button onClick={() => setActiveSection('life')}><span>私囊</span><b><AnimatedNumber value={state.privateFunds} /><small>两</small></b></button><button className="rule-seal" onClick={() => openRule()} title="则例册 · 为什么不能" aria-label="打开则例册"><span>例</span><small>则</small></button><button className="power-seal" onClick={() => { setOverlay('power'); focusOn('power-folio') }} title="权界纸 · 能 / 可 / 该" aria-label="打开权界纸"><span>权</span><small>界</small></button><button className="goal-seal" onClick={() => openGoal('.goal-seal')} title={currentGoal?.statement ?? '尚未立志'}>{currentGoal?.seal ?? '志'}</button><ReadPrefs /><PaperTexture /></div>
        </header>

        <div className={`workspace ${activeSection !== 'today' ? 'paper-workspace' : ''}`}>
          <AnimatePresence mode="wait">
            {activeSection === 'today' && <motion.div className="scene-layout" key="today" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .2 }}>
            <div className="scene-stage">
            <AnimatePresence custom={sceneDirection} initial={false}>
            <motion.section ref={scenePanelRef} className={`scene-panel scene-${scene}`} key={scene} custom={sceneDirection} variants={sceneVariants} initial="enter" animate="center" exit="exit" transition={{ duration: reduceMotion ? 0 : .3, ease: [.22, 1, .36, 1] }} onKeyDown={handleHotspotKey} aria-label="场景热点 · 方向键切换" data-sound={`scene:${scene}`}>
              <SceneArt scene={scene} riverWorking={Boolean(state.plan) || state.day >= 8} />
              <div className="scene-shade" />
              {scene === 'river' && <RiverProjection state={state} />}
              <div className="scene-caption"><span className="eyebrow">此刻所在</span><h1>{sceneName}</h1><div>{period === '夜' ? <MoonStar size={14} /> : <Sun size={14} />}<span>{sceneWeather}</span><i /><span>移动不耗时段</span></div></div>
              <ScenePresence state={state} scene={scene} period={period} onThing={handlePresenceThing} onAsk={handlePresenceAsk} onOpenPerson={openPerson} onOpenIntel={openIntelFromParley} />
              <button className="desk-tab" onClick={() => setOverlay('desk')} aria-label="打开今日案头"><span>案头</span></button>
              <button className="scene-intel-button" onClick={() => setOverlay('intelligence')}><Search size={16} /><span>情报</span>{state.clues.length > 0 && <b>{state.clues.length}</b>}</button>

              {scene === 'county' && <>
                <button className="scene-hotspot hotspot-document" data-sound="paper:open" onClick={() => openDocument('original')}><span className="hotspot-icon"><ScrollText size={18} /></span><span className="hotspot-label"><b>东堤呈文</b><small>两版有改 · 展开</small></span><i /></button>
                <button className="scene-hotspot hotspot-books" data-sound="ledger:open" onClick={() => setActiveSection('ledger')}><span className="hotspot-icon"><BookOpen size={18} /></span><span className="hotspot-label"><b>旧账册</b><small>账面四千五百两</small></span><i /></button>
                <button className="scene-hotspot hotspot-seal" data-sound="plan:open" onClick={openPlan}><span className="hotspot-icon"><Stamp size={18} /></span><span className="hotspot-label"><b>印匣</b><small>预演抢护签押</small></span><i /></button>
                <button className="scene-hotspot hotspot-invitation" data-sound="banquet:open" onClick={() => setOverlay('banquet')}><span className="hotspot-icon"><Gift size={18} /></span><span className="hotspot-label"><b>桑宅请帖</b><small>今夜 · 接风宴</small></span><i /></button>
                <button className="scene-exit exit-left" data-sound="step" onClick={() => changeScene('river')}><Footprints size={17} /><span>出县衙，往东堤</span><ChevronRight size={16} /></button>
              </>}

              {scene === 'river' && <>
                <button className="scene-hotspot hotspot-seep" data-sound="probe" onClick={handleProbe}><span className="hotspot-icon"><Waves size={18} /></span><span className="hotspot-label"><b>{state.probeKnown ? '探挖记录 E-007' : '渗水点'}</b><small>{state.probeKnown ? '闸底淘空三尺' : '亲勘 / 探挖 · 1 时段'}</small></span><i /></button>
                <button className="scene-hotspot hotspot-material" data-sound="ledger:material" onClick={() => setActiveSection('ledger')}><span className="hotspot-icon"><PackageOpen size={18} /></span><span className="hotspot-label"><b>料场</b><small>到场 {state.material.arrived} / 在途 {state.material.transit} / 未发 {state.material.unsent}</small></span><i /></button>
                <button className="scene-hotspot hotspot-workers" data-sound="person:foreman" onClick={() => openPerson('foreman')}><span className="hotspot-icon"><UsersRound size={18} /></span><span className="hotspot-label"><b>堡夫棚</b><small>赵九河愿带路</small></span><i /></button>
                <button className="scene-hotspot hotspot-plan" data-sound="plan:open" onClick={openPlan}><span className="hotspot-icon"><Stamp size={18} /></span><span className="hotspot-label"><b>险工牌</b><small>{taskStarted ? '抢护执行中' : '预演抢护 · 先抢后报'}</small></span><i /></button>
                <button className="scene-exit exit-left" data-sound="step" onClick={() => changeScene('county')}><ArrowLeft size={17} /><span>回县衙</span></button>
              </>}

              {scene === 'study' && <>
                <button className="scene-hotspot hotspot-document" data-sound="audit" onClick={handleAudit}><span className="hotspot-icon"><FileSearch size={18} /></span><span className="hotspot-label"><b>灯下旧册</b><small>{audited ? '借领状已取得' : '细查三百两 · 1 时段'}</small></span><i /></button>
                <button className="scene-hotspot hotspot-books" data-sound="goal:open" onClick={() => openGoal('.scene-hotspot[data-sound="goal:open"]')}><span className="hotspot-icon"><BookMarked size={18} /></span><span className="hotspot-label"><b>志向印</b><small>{currentGoal ? `${currentGoal.title} · 可改写` : '尚未立志'}</small></span><i /></button>
                <button className="scene-hotspot hotspot-invitation" data-sound="banquet:open" onClick={() => setOverlay('banquet')}><span className="hotspot-icon"><MoonStar size={18} /></span><span className="hotspot-label"><b>案角请帖</b><small>接风宴 · 今夜取舍</small></span><i /></button>
                <button className="scene-exit exit-left" data-sound="step" onClick={() => changeScene('county')}><ArrowLeft size={17} /><span>回签押房</span></button>
              </>}

            </motion.section>
            </AnimatePresence>
            <div className="scene-switcher" aria-label="切换所在场景"><button className="scene-atlas-button" onClick={() => openAtlas('map')} aria-label="抽阅一县舆图" title="抽阅一县舆图"><Map size={15} /><span>舆图</span></button>{([['county', '县衙'], ['river', '东堤'], ['study', '夜书房']] as Array<[SceneId, string]>).map(([id, label]) => <button key={id} data-sound="step" className={scene === id ? 'active' : ''} aria-pressed={scene === id} onClick={() => changeScene(id)}>{scene === id && <motion.span className="scene-switch-ink" layoutId="scene-switch-ink" transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 430, damping: 35 }} aria-hidden="true" />}<span>{label}</span></button>)}</div>
            </div>
            <TodayAside {...todayAsideProps} />
            </motion.div>}
            {activeSection === 'affairs' && <AffairsSection key="affairs" state={state} worldTicks={game.worldTicks} eventTimes={game.worldEventTimes} onOpenPlan={openPlan} onOpenEvidence={() => setOverlay('evidence')} onOpenReview={() => setOverlay('review')} onOpenEpilogue={() => setOverlay('epilogue')} onNavigate={navigate} onGoRiver={() => { setActiveSection('today'); changeScene('river') }} onOpenCausality={openCausality} onOpenBrief={openBrief} onCloseAftermath={closeAftermath} clockRequest={clockRequest} onOpenWorld={currentEvent ? () => setOverlay('world') : undefined} formalWorld={formalWorld} onOpenFormalWorld={openFormalWorld} />}
            {activeSection === 'people' && <PeopleSection key="people" state={state} onSelect={(id, origin) => openPerson(id, origin)} onOpenDebt={openDebt} onOpenDebtFor={openDebtFor} focusRequest={peopleRequest} />}
            {activeSection === 'ledger' && <LedgerSection key="ledger" unlocked={state.unlocked} selected={selectedLedger} onToggle={id => toggleSelection(id, 'ledger')} onRemember={handleRememberLedger} remembered={ledgerRemembered} onReport={handleReportLedger} onAudit={handleAudit} audited={audited} onOpenEvidence={() => setOverlay('evidence')} material={state.material} state={state} recentSpots={recentForDesk} onRecentJump={jumpRecent} readAcrossJump={readAcrossJump} onOpenLastReview={focus => openDocumentAt(focus, 'ledger')} reviewOrigin={currentOrigin ?? undefined} onBackReviewOrigin={backToReviewOrigin} onOpenFolio={openFolio} />}
            {activeSection === 'life' && <LifeSection key="life" privateFunds={state.privateFunds} giftEntries={state.giftEntries} onOpenBanquet={() => setOverlay('banquet')} onOpenAtlas={stationId => openAtlas('city', stationId)} log={state.log} period={period} state={state} gateDecisions={game.gateDecisions} requestedSpace={lifeDestination.space} requestedStreetId={lifeDestination.streetId} requestVersion={lifeDestination.version} recentSpots={recentForDesk} onRecentJump={jumpRecent} readAcrossJump={readAcrossJump} onOpenRumor={openRumorTarget} onOpenPlace={openPlace} />}
          </AnimatePresence>
        </div>
      </main>

      <AnimatePresence>
        {daybreak && <motion.div className="daybreak-handoff" data-handoff="夜-晨" key={`daybreak-${state.day}`} aria-hidden="true" initial={{ opacity: 0, clipPath: reduceMotion ? 'inset(0%)' : 'inset(49.5% 0% 49.5% 0%)' }} animate={{ opacity: 1, clipPath: 'inset(0%)' }} exit={{ opacity: 0, clipPath: reduceMotion ? 'inset(0%)' : 'inset(0% 0% 100% 0%)' }} transition={{ duration: reduceMotion ? 0 : .72, ease: [.76, 0, .24, 1] }} onAnimationComplete={() => setDaybreak(false)}>
          <div className="daybreak-horizon" />
          <motion.div className="daybreak-inscription" initial={{ opacity: 0, y: reduceMotion ? 0 : 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduceMotion ? 0 : -10 }} transition={{ duration: reduceMotion ? 0 : .36 }}><span>夜卷已合</span><i /><b>第{dayNames[state.day - 1]}日 · 晨</b><small>光从案头重新起笔</small></motion.div>
        </motion.div>}
      </AnimatePresence>

      <AnimatePresence>
        {overlay === 'atlas' && <AtlasDrawer key="atlas" state={state} period={period} scene={scene} initialView={atlasEntry.view} initialNode={atlasEntry.node} initialCityLocation={atlasEntry.location} initialStreetId={atlasEntry.streetId} onClose={() => setOverlay(null)} onGoRiver={() => { setOverlay(null); setActiveSection('today'); changeScene('river') }} onGoCounty={() => { setOverlay(null); setActiveSection('today'); changeScene('county') }} onGoStudy={() => { setOverlay(null); setActiveSection('today'); changeScene('study') }} onReturnStreet={stationId => openLifeDestination('street', stationId)} onReturnHome={() => openLifeDestination('home')} onOpenLedger={() => { setReturnSpot(captureSpot('一县舆图', atlasEntry.view === 'city' ? '城郭 · 旧账与三数' : '抵达样张 · 料账')); setOverlay(null); setActiveSection('ledger') }} onOpenForeman={() => { setReturnSpot(captureSpot('一县舆图', '抵达样张 · 堡夫头')); openPerson('foreman') }} onOpenBanquet={() => { setReturnSpot(captureSpot('一县舆图', '城郭 · 接风请帖')); setOverlay('banquet') }} onOpenPerson={id => { setReturnSpot(captureSpot('一县舆图', '城郭 · 桑鹤龄名帖')); openPerson(id) }} onOpenPlace={openPlace} onOpenLocation={id => { recordPlace(id); setLocationScene(id); if (id === 'ferry') setLocationAnchor('boat'); else if (id === 'station') setLocationAnchor('register'); else if (id === 'town') setSettlementAnchor('market'); else setSettlementAnchor('ancestral'); setAtlasEntry({ view: 'map', location: 'county', node: id }); setOverlay('location') }} onContextChange={context => setAtlasEntry(current => ({ ...current, ...context }))} onCityLocationChange={(location, streetId) => setAtlasEntry(current => ({ ...current, location, streetId }))} />}
        {overlay === 'location' && (locationScene === 'town' || locationScene === 'manor' ? <SettlementScene key="settlement" initialLocation={locationScene} initialAnchor={settlementAnchor} state={state} period={period} onClose={() => setOverlay(null)} onReturnAtlas={node => { setAtlasEntry({ view: 'map', location: 'county', node }); setOverlay('atlas') }} onOpenEvidence={() => { setReturnSpot(captureSpot(locationScene === 'town' ? '青石镇' : '桑家庄', '地点查验 · 旧欠证据')); setOverlay('evidence') }} onOpenPerson={id => { setReturnSpot(captureSpot(locationScene === 'town' ? '青石镇' : '桑家庄', '地点查验 · 人物卷')); openPerson(id) }} onOpenPlan={() => { setReturnSpot(captureSpot(locationScene === 'town' ? '青石镇' : '桑家庄', '地点查验 · 抢护委牌')); openPlan() }} onOpenPlace={openPlace} onLocationChange={setLocationScene} onAnchorChange={setSettlementAnchor} /> : <LocationScene key="location" initialLocation={locationScene} initialAnchor={locationAnchor} state={state} period={period} onClose={() => setOverlay(null)} onReturnAtlas={node => { setAtlasEntry({ view: 'map', location: 'county', node }); setOverlay('atlas') }} onOpenLedger={() => { setReturnSpot(captureSpot(locationScene === 'ferry' ? '河湾渡口' : '北驿铺', '地点查验 · 料账核对')); setOverlay(null); setActiveSection('ledger') }} onOpenIntelligence={() => { setReturnSpot(captureSpot(locationScene === 'ferry' ? '河湾渡口' : '北驿铺', '地点查验 · 情报来源')); setOverlay('intelligence') }} onOpenReview={() => { setReturnSpot(captureSpot(locationScene === 'ferry' ? '河湾渡口' : '北驿铺', '地点查验 · 上宪来文')); setOverlay('review') }} onOpenPlace={openPlace} onLocationChange={setLocationScene} onAnchorChange={setLocationAnchor} />)}
        {overlay === 'document' && <DocumentWorkspace key="document" mode={docMode} onModeChange={setDocMode} selected={selectedCompare} onToggle={id => toggleSelection(id, 'document')} onRemember={handleRememberDoc} remembered={docRemembered} onClose={() => { setDocFocusHint(null); setOverlay(null) }} state={state} onOpenReview={() => openDocumentRoute('review', '上宪来文')} onOpenEvidence={() => openDocumentRoute('evidence', '证据并置')} onOpenEpilogue={() => openDocumentRoute('epilogue', '考语与行状')} onOpenBrief={openBrief} focusHint={docFocusHint} reviewOrigin={currentOrigin ?? undefined} onBackToOrigin={backToReviewOrigin} onOpenFolio={openFolio} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} />}
        {overlay === 'plan' && <PlanDrawer key="plan" onClose={() => setOverlay(null)} onConfirm={handleConfirmPlan} canPlan={!taskStarted} state={state} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} />}
        {overlay === 'intelligence' && <IntelligenceDrawer key="intel" clues={state.clues} asked={state.asked} onClose={() => setOverlay(null)} onOpenSource={openSource} onOpenEvidence={openEvidenceFromIntelligence} state={state} readAcrossJump={readAcrossJump} onOpenLastReview={focus => openDocumentAt(focus, 'intel')} onOpenRumor={openRumorTarget} reviewOrigin={currentOrigin ?? undefined} onBackReviewOrigin={backToReviewOrigin} initialFilter={intelFilter} initialFocusSelector={intelInitialFocus ?? undefined} onInitialFocusHandled={() => setIntelInitialFocus(null)} onFilterChange={setIntelFilter} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} />}
        {overlay === 'evidence' && <EvidenceBoard key="evidence" state={state} initialRef={evidenceFocus} initialExpanded={evidenceExpanded} onExpandedChange={setEvidenceExpanded} onClose={() => { setOverlay(null); setEvidenceFocus(null); setEvidenceExpanded(null) }} onOpenSource={openSource} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} />}
        {overlay === 'banquet' && <BanquetModal key="banquet" period={period} onClose={() => setOverlay(null)} onChoose={handleBanquet} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} />}
        {overlay === 'person' && <PersonPanel key="person" person={selectedPerson} state={state} onClose={() => setOverlay(null)} onAsk={handleAsk} archivePage={personArchive} onArchivePage={setPersonArchive} onOpenPerson={id => { setSelectedPersonId(id); setPersonArchive('home') }} onOpenEvidence={ref => { setEvidenceFocus(ref); setEvidenceExpanded(ref); setReturnSpot(captureSpot('人物档案', `${selectedPerson.name} · 历史与公文 · ${ref}`)); setOverlay('evidence'); focusOn('evidence-chain') }} onOpenIntel={() => { setReturnSpot(captureSpot('人物档案', `${selectedPerson.name} · 全貌档案`)); setOverlay('intelligence'); focusOn('intel-drawer') }} onGoScene={scene => { setOverlay(null); setActiveSection('today'); changeScene(scene) }} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} />}
        {overlay === 'review' && <OfficialReview key="review" state={state} onClose={() => setOverlay(null)} onAction={handleOfficial} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} />}
        {overlay === 'world' && currentEvent && <WorldEventCard key={`world-${currentEvent.id}`} event={currentEvent} onChoose={chooseEventOption} onLater={() => { narrator.dismiss(); setOverlay(null) }} currentDay={state.day} onLocateDay={locateWorldDay} generated={Boolean(generatedEvent && currentEvent.id === generatedEvent.id)} optionNotes={generatedNotes} />}
        {overlay === 'world' && !currentEvent && <NarrationCard key="narration" run={narrator.run} ready={narrator.ready} intent={narrationIntent} onIntent={setNarrationIntent} onAwait={() => narrator.awaitInk(narrationIntent)} onSkip={narrator.skip} onCancel={() => { narrator.cancel(); setOverlay(null) }} configSlot={<NarratorConfig defaultOpen={!narrator.ready} />} />}
        {overlay === 'epilogue' && <EpilogueCard key="epilogue" state={state} gateDecisions={game.gateDecisions} onClose={() => setOverlay(null)} onAdvanceChapter={handleChapterAdvance} onOpenCausality={openEpilogueCausality} onLocate={locateFromEpilogue} onOpenReviewGroup={focus => openDocumentAt(focus, 'epilogue')} onOpenStreet={() => openRumorTarget('street')} reviewOrigin={currentOrigin ?? undefined} onBackReviewOrigin={backToReviewOrigin} onOpenFolio={openFolio} verdict={verdictOf(state)} onRestart={() => { game.resetGame(); narrator.cancel(); setPrologueDone(false); setOverlay(null); setActiveSection('today'); changeScene('county') }} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} />}
        {overlay === 'power' && <PowerFolio key="power" state={state} onClose={() => setOverlay(null)} handlers={powerOverlayHandlers} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} initialContext={powerContext} onContextChange={setPowerContext} initialEchoFocus={powerEchoFocus} onEchoFocusChange={setPowerEchoFocus} />}
        {overlay === 'rule' && <RuleBook key="rule" state={state} initialClause={ruleFocus} onClose={() => setOverlay(null)} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} />}
        {overlay === 'brief' && <BriefDraft key="brief" state={state} onClose={() => setOverlay(null)} onOpenPlan={() => { setReturnSpot({ ...captureSpot('拟稿', '抢护委牌'), parent: returnSpot }); openPlan() }} onOpenReview={() => { setReturnSpot({ ...captureSpot('拟稿', '上宪来文'), parent: returnSpot }); setOverlay('review') }} onOpenDossier={() => { openDocument('dossier'); focusOn('doc-kind-chain') }} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} />}
        {overlay === 'debt' && <DebtLedger key="debt" state={state} onClose={() => { setOverlay(null); setReturnSpot(null) }} onOpenPerson={id => { const person = people.find(item => item.id === id); setDebtFocusId(id); setReturnSpot({ ...captureSpot('人情簿', `${person?.name ?? '人物'} · 名目`), debtFocusId: id, parent: returnSpot }); openPerson(id) }} focusPersonId={debtFocusId ?? undefined} onBackToNetwork={id => { locatePeopleNetwork(id); setReturnSpot(null) }} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} />}
        {overlay === 'profile' && <ProfileFolio key="profile" state={state} onClose={() => setOverlay(null)} onOpenPower={() => { setReturnSpot(captureSpot('自我履历', '权界纸')); setOverlay('power'); focusOn('power-folio') }} onOpenLedger={() => { setReturnSpot(captureSpot('自我履历', '账房 · 三数')); setOverlay(null); setActiveSection('ledger'); focusOn('ledger-three') }} onOpenGift={() => { setReturnSpot(captureSpot('自我履历', '生活 · 礼簿')); openLifeDestination('gift'); focusOn('gift-sheet') }} onOpenCitation={() => { setReturnSpot(captureSpot('自我履历', '章末 · 考语')); setOverlay('epilogue') }} onOpenEpilogue={() => { setReturnSpot(captureSpot('自我履历', '章末 · 实迹')); setOverlay('epilogue') }} onOpenIntel={() => { setReturnSpot(captureSpot('自我履历', '情报台账')); setOverlay('intelligence'); focusOn('intel-drawer') }} onOpenPeople={() => { setReturnSpot(captureSpot('自我履历', '人情 · 名册')); setOverlay(null); setActiveSection('people') }} onOpenAffairs={() => { setReturnSpot(captureSpot('自我履历', '事务盘 · 十日时钟')); setOverlay(null); setActiveSection('affairs'); focusOn('world-clock') }} initialAnchor={profileAnchor} onAnchorChange={setProfileAnchor} />}
        {overlay === 'causality' && <CausalitySheet key="causality" state={state} onClose={() => setOverlay(null)} onOpen={handler => powerHandlers[handler]?.()} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} />}
        {overlay === 'desk' && <DrawerFrame key="desk" title="今日案头" eyebrow="掌上案头 / 与桌面同源" onClose={() => setOverlay(null)} className="desk-drawer"><div className="drawer-scroll desk-sheet"><TodayAside {...todayAsideProps} idPrefix="desk" withDeskIndex /></div></DrawerFrame>}
        {overlay === 'summary' && <DaySummary key="summary" log={state.log} privateFunds={state.privateFunds} day={state.day} reckoning={goalReckoningOf(state)} onContinue={handleNextDay} onLocate={locateFromLog} />}
        {overlay === 'signing' && state.plan && <SigningSeal key="signing" plan={state.plan} onDone={finishSigning} />}
        {overlay === 'exam' && <ImperialExamPreview key="exam" onClose={() => setOverlay(null)} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} />}
        {overlay === 'opening' && <P7bOpening key="opening" returnTarget={formalWorldReturnTarget} onClose={() => setOverlay(null)} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} />}
        {((!prologueDone && overlay !== 'exam' && overlay !== 'opening') || overlay === 'goal') && <GoalPrologue key="goal" selected={state.goalId} onSelect={game.setGoal} onStart={() => { if (!state.goalId) return; setReturnSpot(null); setPrologueDone(true); setOverlay(null) }} onOpenExam={() => { setReturnSpot(captureSpot('立志纸', 'P7a 科举空白开局')); setOverlay('exam') }} onOpenOpening={() => openFormalWorld()} onReset={prologueDone || game.restored ? () => { setReturnSpot(null); game.resetGame(); setPrologueDone(false); setOverlay(null); setActiveSection('today'); changeScene('county') } : undefined} saveSummary={prologueDone || game.restored ? saveSummary : undefined} onExport={exportSave} onPrepareImport={game.preparePortableImport} onCommitImport={game.commitPortableImport} onListSavedWorlds={game.listSavedWorlds} onChooseSavedWorld={game.chooseSavedWorld} onDeleteSavedWorld={game.deleteSavedWorld} activeWorldId={game.activeWorldId} narrativeSlot={<NarratorConfig />} returnContext={returnSpot} onReturnContext={() => returnToSpot(returnSpot)} formalWorld={formalWorld} onOpenFormalWorld={openFormalWorld} />}
      </AnimatePresence>

      <AnimatePresence>
        {returnSpot && (
          <motion.button
            type="button"
            className="return-chip"
            key="return-chip"
            onClick={() => returnToSpot(returnSpot)}
            data-overlay={overlay ? 'true' : 'false'}
            data-return-scroll={returnSpot.scrollTop}
            data-folio-mount="true"
            aria-label={`回到${returnSpot.label}${returnSpot.detail ? ` · ${returnSpot.detail}` : ''}`}
            initial={{ opacity: 0, x: reduceMotion ? 0 : -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: reduceMotion ? 0 : -8 }}
            transition={{ duration: reduceMotion ? 0 : .18 }}
          >
            <ArrowLeft size={12} />
            <span className="return-chip-text"><span>回 · {returnSpot.label}</span><small>{returnSpot.detail}</small></span>
          </motion.button>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {arrivedSpot && (
          <motion.div
            className="return-arrived"
            key={`arrived-${arrivedSpot}`}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, x: reduceMotion ? 0 : -8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, y: reduceMotion ? 0 : -3 }}
            transition={{ duration: reduceMotion ? 0 : .2 }}
          >
            <Check size={11} />
            <span>已归位</span>
            <small>{arrivedSpot}</small>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>{toast && <motion.div className="toast" key={toast.id} role="status" aria-live="polite" aria-atomic="true" initial={{ opacity: 0, y: reduceMotion ? 0 : 14, x: reduceMotion ? 0 : 12, scale: reduceMotion ? 1 : .985 }} animate={{ opacity: 1, y: 0, x: 0, scale: 1 }} exit={{ opacity: 0, y: reduceMotion ? 0 : 5, x: reduceMotion ? 0 : 16 }} transition={{ duration: reduceMotion ? 0 : .22, ease: 'easeOut' }}><div className="toast-seal"><Check size={17} /></div><div><h3>{toast.title}</h3><p>{toast.detail}</p></div><button onClick={dismissToast} aria-label="关闭提示" title="收起通知"><X size={15} /></button></motion.div>}</AnimatePresence>
    </div>
    </RuleBookContext.Provider>
    </FocusContext.Provider>
    </MotionConfig>
  )
}
