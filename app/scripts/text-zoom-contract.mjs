import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

// 200% 浏览器页面缩放的等效 CSS 视口：1440→720、1024→512。
// 依赖已启动的 vite dev server；只测既有页面，不注入字号或改写产品 DOM。
const BASE = process.env.GUANYUAN_URL ?? 'http://127.0.0.1:5199'
const OUT = process.env.TEXT_ZOOM_OUT ?? `${process.env.TEMP ?? '/tmp'}/guanyuan-text-zoom`
const requestedIds = new Set((process.env.TEXT_ZOOM_IDS ?? '').split(',').map(id => id.trim()).filter(Boolean))
const scoped = items => requestedIds.size ? items.filter(([id]) => requestedIds.has(id)) : items
const smokeFixtureUrl = name => { const url = new URL(BASE); url.searchParams.set('smoke', name); return url.toString() }
mkdirSync(OUT, { recursive: true })

const surfaces = [
  ['prologue', '立志'],
  ['today', '今日案头'],
  ['affairs', '事务盘'],
  ['people', '人情'],
  ['ledger', '账房'],
  ['cases', '案卷'],
  ['life', '生活'],
]
const overlaySurfaces = [
  ['intelligence', '情报台账', '.intelligence-drawer', '.intelligence-drawer'],
  ['evidence', '证据板', '.evidence-board', '.evidence-board'],
  ['plan', '抢护委牌', '.plan-drawer', '.plan-drawer'],
  ['person', '人物卷', '.side-drawer', '.side-drawer'],
  ['archive', '全貌档案', '.side-drawer', '.person-archive'],
  ['debt', '人情簿', '.debt-folio', '.debt-folio'],
  ['power', '权界纸', '.pw-folio', '.pw-folio'],
  ['rule', '则例册', '.rb-folio', '.rb-folio'],
  ['save', '存档案卷', '.save-folio', '.save-folio-library'],
]
const stateSurfaces = [
  ['banquet', '夜宴', '.banquet-modal', '.banquet-modal'],
  ['summary', '夜结算', '.day-summary', '.day-summary'],
  ['official', '上宪批答', '.review-paper', '.review-paper'],
  ['officialAction', '上宪批答 · 压案查验', '.review-paper', '[data-action-id="suppress"][aria-pressed="true"]'],
  ['officialConfirm', '上宪批答 · 压案确认', '.review-paper', '.action-confirm'],
  ['officialConfirmed', '上宪批答 · 压案入卷', '.review-paper', '.review-paper[data-reply-state="archived"] .action-archive-seal'],
  ['officialFreshEndorse', '上宪六法 · 批驳查验', '.review-paper', '[data-action-id="endorse"][aria-pressed="true"]'],
  ['officialFreshCommissioner', '上宪六法 · 覆勘查验', '.review-paper', '[data-action-id="commissioner"][aria-pressed="true"]'],
  ['officialFreshFiles', '上宪六法 · 调卷查验', '.review-paper', '[data-action-id="files"][aria-pressed="true"]'],
  ['officialFreshCitation', '上宪六法 · 考语查验', '.review-paper', '[data-action-id="citation"][aria-pressed="true"]'],
  ['officialFreshImpeach', '上宪六法 · 揭参查验', '.review-paper', '[data-action-id="impeach"][aria-pressed="true"]'],
  ['officialImpeachConfirm', '上宪六法 · 揭参确认', '.review-paper', '.action-confirm'],
  ['officialImpeachConfirmed', '上宪六法 · 揭参入卷', '.review-paper', '.review-paper[data-reply-state="archived"] .action-archive-seal'],
  ['officialEndorseConfirmed', '上宪六法 · 批驳入卷', '.review-paper', '.review-paper[data-reply-state="archived"] .action-archive-seal'],
  ['epilogue', '章末行状', '.career-record', '.career-record'],
  ['epilogueCorner', '章末折角', '.career-record', '.career-corner-slip'],
  ['epilogueDeeds', '章末行状次页', '.career-record', '#career-panel-deeds'],
  ['epilogueReckoning', '章末志向对账', '.career-record', '#career-panel-reckoning'],
  ['epilogueLegacy', '章末留下的账', '.career-record', '#career-panel-legacy'],
  ['evidencePinExpanded', '证据板 · 来源钉展开', '.evidence-board', '.chain-source-pin[open]'],
  ['evidenceCardExpanded', '证据板 · 原证查验', '.evidence-board', '#chain-inspector'],
  ['evidenceLedgerSelected', '证据板回查 · 账房选中', '.content-section', '.account-row[aria-pressed="true"]'],
  ['evidenceLedgerReturned', '证据板回查 · 来处恢复', '.evidence-board', '.evidence-scroll[data-scroll-restored="done"]'],
  ['evidencePartialUnlock', '证据板 · 审计后部分解锁', '.evidence-board', '[data-chain-id="E-002"] .chain-card'],
  ['evidenceRovingEnd', '证据板 · 末枚来源钉停靠', '.evidence-board', '[data-chain-id="E-003"] .chain-card:focus'],
  ['evidenceComparisonFocused', '证据板 · 并置卡来源联动', '.evidence-board', '.comparison-card[data-comparison-id="B-1"] .text-link:focus'],
  ['epilogueDeedExpanded', '章末 · 借领状行状展开', '.career-record', '#deed-ledger'],
  ['epilogueReadAcrossExpanded', '章末 · 三向对读展开余项', '.career-record', '.read-across[data-readacross-expanded="true"]'],
  ['epilogueLedgerReturned', '章末 · 回账房再归位', '.career-record', '#career-panel-legacy'],
  ['todayOutcome', '今日案头 · 验收已下', '.desk-sheet', '.desk-sheet .outcome-slip'],
  ['peopleDebtFocused', '人情谱 · 名目定位人情簿', '.debt-folio', '.debt-entry[data-person-id="xiancheng"][data-debt-focus="true"]'],
  ['briefImpeach', '文书拟稿 · 揭参稿', '.brief-folio', '.brief-sheet[aria-label="揭拟稿"]'],
  ['profileAccum', '自我履历 · 积累墨点带', '.profile-folio', '#profile-sec-accum'],
  ['worldExposureExpanded', '世界事件 · 曝光四档展开', '.world-card', '#world-exposure-sheet'],
  ['dossierOutcome', '卷宗 · 验收题销条目', '.document-sheet', '.dossier-outcome'],
  ['powerStudy', '权界纸 · 夜书房场合', '.pw-folio', '.pw-folio[data-seat="study"]'],
  ['archiveZhubuHistory', '人物档案 · 主簿历史与公文', '.side-drawer', '.person-archive[data-person-id="zhubu"] .archive-chip.is-link'],
  ['documentCompareFocused', '呈文对勘 · 险工范围焦点', '.document-sheet', '.compare-row.is-focused button[aria-pressed="true"]'],
  ['dossierReviewSelected', '卷宗 · 府札回文条目', '.document-sheet', '.dossier-folio[data-dossier-entry="review"] .dossier-action-slips'],
  ['ruleClauseSelected', '则例册 · 因果条款本局投影', '.rb-folio', '.rb-correspondence .rb-projection-lines'],
  ['powerEchoOutcome', '权界纸 · 验收四受众回声', '.pw-folio', '.pw-echo .pw-audience'],
  ['archiveTraits', '人物档案 · 主簿能力与称号', '.side-drawer', '.person-archive[data-person-id="zhubu"] .panel-radars'],
  ['banquetDaytimeBlocked', '桑宅请帖 · 白昼不能定宴', '.banquet-modal', '.banquet-modal .rb-why-not'],
  ['dossierEvidenceSelected', '卷宗 · 并置附纸条目', '.document-sheet', '.dossier-folio[data-dossier-entry="evidence"] .dossier-comparison-list'],
  ['ruleLongActionSelected', '则例册 · 长动作条款投影', '.rb-folio', '.rb-correspondence .rb-projection-lines'],
  ['powerEchoPlan', '权界纸 · 委牌四受众回声', '.pw-folio', '.pw-echo .pw-audience'],
  ['archiveZhubuPlayer', '人物档案 · 主簿玩家关系', '.side-drawer', '.person-archive[data-person-id="zhubu"] .archive-tokens'],
  ['documentOriginal', '呈文原件 · 东堤呈文', '.document-sheet', '#document-panel[data-doc-mode="original"]'],
  ['dossierEvidenceEmpty', '卷宗 · 附纸未并置空态', '.document-sheet', '.dossier-folio[data-dossier-entry="evidence"] .dossier-empty'],
  ['evidenceE002Expanded', '证据板 · 借领状原证展开', '.evidence-board', '#chain-inspector'],
  ['powerEchoGift', '权界纸 · 接风宴四受众回声', '.pw-folio', '.pw-echo .pw-audience'],
  ['powerCommissionContext', '权界纸 · 委牌在手场合', '.pw-folio', '.pw-folio[data-seat="commission"]'],
  ['profilePower', '自我履历 · 能可能该', '.profile-folio', '#profile-sec-power'],
  ['archiveSecrets', '人物档案 · 主簿信息与秘密', '.side-drawer', '.person-archive[data-person-id="zhubu"] .obtained-claim'],
  ['epilogueDeedPlanExpanded', '章末 · 签押行状展开', '.career-record', '#deed-plan'],
  ['evidenceE003Expanded', '证据板 · 旧欠票据原证展开', '.evidence-board', '#chain-inspector'],
  ['ruleEchoUnknownSelected', '则例册 · 未详就不推断', '.rb-folio', '.rb-correspondence .rb-projection-lines'],
  ['powerRiverContext', '权界纸 · 东堤河工场合', '.pw-folio', '.pw-folio[data-seat="river"]'],
  ['powerReviewContext', '权界纸 · 府衙审查场合', '.pw-folio', '.pw-folio[data-seat="review"]'],
  ['archiveRelationsNavigate', '人物档案 · 关系节点跳转', '.side-drawer', '.person-archive[data-person-id="xiancheng"]'],
  ['epilogueDeedPeopleExpanded', '章末 · 问人行状展开', '.career-record', '#deed-people'],
  ['dossierReviewEmpty', '卷宗 · 尚无县署回文', '.document-sheet', '.dossier-folio[data-dossier-entry="review"] .dossier-empty'],
  ['cityGateBoundary', '城郭 · 城门边界', '.atlas-drawer', '.city-atlas[data-city-location-active="gate"]'],
  ['intelligenceFreshEmpty', '情报台账 · 新局双空态', '.intelligence-drawer', '.intelligence-records .empty-paper'],
  ['briefFreshEmpty', '文书拟稿 · 三体不可用', '.brief-folio', '.brief-empty'],
  ['dossierOutcomeEmpty', '卷宗 · 题销未届', '.document-sheet', '.dossier-folio[data-dossier-entry="outcome"] .dossier-empty'],
  ['personNameCardBackExpanded', '人物名帖 · 接触路径展开', '.side-drawer', '.name-card[data-face="back"] .name-card-more[aria-expanded="true"]'],
  ['personUnknownVeiled', '人物卷 · 闻名认知闸', '.side-drawer', '.panel-veiled .empty-paper'],
  ['settlementMarketLocked', '青石镇 · 粮行未解锁', '.settlement-scene', '[data-settlement-anchor="market"][aria-pressed="true"]'],
  ['epilogueDeedOutcomeExpanded', '章末 · 验收行状展开', '.career-record', '#deed-outcome'],
  ['documentCompareRemembered', '呈文对勘 · 疑点已记入台账', '.document-sheet', '.remember-button.is-done'],
  ['officialFreshCitationArchived', '上宪六法 · 考语入卷', '.review-paper', '.review-paper[data-reply-state="archived"] .action-archive-seal'],
  ['evidenceFreshLocked', '证据板 · 新局单证锁定', '.evidence-board', '.chain-note'],
  ['personAskCommitted', '人物卷 · 正式问话已提交', '.side-drawer', '.obtained-claim'],
  ['settlementSoilLocked', '桑家庄 · 土源未签押', '.settlement-scene', '[data-settlement-anchor="soil"][aria-pressed="true"]'],
  ['locationStationRegisterFresh', '北驿铺 · 号簿尚无回文', '.location-scene', '[data-location-anchor="register"][aria-pressed="true"]'],
  ['epilogueDeedDocumentExpanded', '章末 · 呈文行状展开', '.career-record', '#deed-document'],
  ['archiveSecretsUnasked', '人物档案 · 未问秘密空态', '.side-drawer', '.person-archive[data-person-id="foreman"] .archive-empty'],
  ['evidenceArchiveOriginExpanded', '证据板 · 档案回查预展开', '.evidence-board', '#chain-inspector'],
  ['evidenceArchiveExternalExpanded', '证据板 · 委员勘报回查', '.evidence-board', '#chain-inspector'],
  ['evidenceArchiveProbeExpanded', '证据板 · 探挖记录回查', '.evidence-board', '#chain-inspector'],
  ['evidenceFreshEmpty', '证据板 · 新局问题与并置双空态', '.evidence-board', '.chain-questions .chain-empty'],
  ['evidenceQuestionsReady', '证据板 · 三证五问就绪', '.evidence-board', '.chain-questions article'],
  ['evidenceExternalShelfReady', '证据板 · 卷外凭据入板', '.evidence-board', '.external-evidence-card'],
  ['evidenceQuestionExternalReturned', '证据板 · 卷外问题所据回查', '.evidence-board', '#chain-inspector'],
  ['evidenceQuestionLedgerReturned', '证据板回查 · 借领旧欠选中', '.content-section', '.ledger-preview-note'],
  ['ledgerGapJumpComparison', '账房 · 差额跳转并置', '.content-section', '.ledger-preview-note'],
  ['ledgerSelectionDeselected', '账房 · 取消选择归零', '.content-section', '.selection-placeholder'],
  ['epilogueSeamGhost', '章末 · 骑缝透印', '.career-record', '#career-seam-slip'],
  ['epilogueTabKeyboard', '章末 · 键盘翻页', '.career-record', '#career-panel-deeds'],
]
const featureSurfaces = [
  ['world', '世界事件卡', '.world-card', '.world-card'],
  ['causality', '因果纸', '.causal-folio', '.causal-folio'],
  ['brief', '详文拟稿', '.brief-folio', '.brief-folio'],
  ['atlas', '舆图', '.atlas-drawer', '.atlas-map-layout'],
  ['arrival', '抵达样纸', '.atlas-drawer', '.arrival-preview'],
  ['city', '城郭图', '.atlas-drawer', '.city-panel'],
  ['journey', '行程样纸', '.atlas-drawer', '.journey-preview'],
  ['ferry', '河湾渡口', '.location-scene', '.location-layout'],
  ['station', '北驿铺', '.location-scene', '.location-layout'],
  ['town', '青石镇', '.settlement-scene', '.location-layout'],
  ['manor', '桑家庄', '.settlement-scene', '.location-layout'],
  ['compare', '呈文对勘', '.document-sheet', '#document-panel[data-doc-mode="compare"]'],
  ['dossier', '卷宗', '.document-sheet', '.dossier-folio'],
  ['profile', '自我履历', '.profile-folio', '.profile-body'],
  ['intelFilterDoubt', '情报台账 · 存疑', '.intelligence-drawer', '.intelligence-records:has-text("你亲手记下的疑点")'],
  ['intelFilterVerified', '情报台账 · 已核实', '.intelligence-drawer', '.intelligence-records .fact-row'],
  ['intelFilterHearsay', '情报台账 · 听说', '.intelligence-drawer', '.intelligence-records:has-text("转述与传闻")'],
  ['intelFilterSpeculation', '情报台账 · 推测空态', '.intelligence-drawer', '.intelligence-records .empty-paper'],
  ['intelPinSelected', '情报台账 · 来源钉选中', '.intelligence-drawer', '.clue-card .clue-source:focus'],
  ['intelDocumentSelected', '情报回查 · 呈文对勘选中', '.document-sheet', '#document-panel[data-doc-mode="compare"]'],
  ['intelDocumentReturned', '情报回查 · 呈文回来处', '.intelligence-drawer', '.drawer-scroll[data-scroll-restored="done"]'],
  ['intelLedgerSelected', '情报回查 · 账房选中', '.content-section', '.account-row[aria-pressed="true"]'],
  ['intelLedgerReturned', '情报回查 · 账房回来处', '.intelligence-drawer', '.drawer-scroll[data-scroll-restored="done"]'],
  ['intelRiverSelected', '情报回查 · 东堤探挖', '.scene-panel', '.hotspot-seep'],
  ['intelRiverReturned', '情报回查 · 东堤回来处', '.intelligence-drawer', '.drawer-scroll[data-scroll-restored="done"]'],
  ['planCoordinator', '抢护委牌 · 协办查验', '.plan-drawer', '.plan-drawer .inline-warning'],
  ['planReady', '抢护委牌 · 可签押', '.plan-drawer', '.plan-ticket-status.ready'],
  ['planRisk', '抢护委牌 · 无会勘风险', '.plan-drawer', '.plan-entitlement .pw-risk-strip'],
  ['signing', '签押纸', '.signing-paper', '.signing-seal'],
  ['reading', '呈文释文', '.document-sheet', '#document-panel[data-doc-mode="reading"]'],
  ['narration', '候墨备笔', '.narration-card', '.narrator-config[data-open="true"]'],
  ['desk', '掌上案头', '.desk-drawer', '.desk-sheet'],
  ['narrationArchive', '候墨查档', '.narration-card', '.narration-stage[data-phase="archive"]'],
  ['narrationDraft', '候墨议拟', '.narration-card', '.narration-stage[data-phase="draft"]'],
  ['narrationInk', '候墨落笔', '.narration-card', '.narration-stage[data-phase="ink"]'],
  ['narrationSettled', '候选成卷', '.world-card', '.world-ai-slip'],
  ['narrationQuiet', '断供回落', '.narration-card', '.narration-quiet'],
  ['readPrefs', '阅览偏好', '.read-prefs-panel', '.read-prefs-panel'],
  ['readPrefsLarge', '阅览大字', '.read-prefs-panel', '.read-prefs-panel'],
  ['readPrefsXLarge', '阅览特大字', '.read-prefs-panel', '.read-prefs-panel'],
  ['readPrefsDenseMuted', '浓墨静音偏好', '.read-prefs-panel', '.read-prefs-panel'],
  ['parley', '当场接谈', '.parley-paper', '.parley-paper'],
  ['parleyAnswer', '接谈释答', '.parley-paper', '.parley-answer'],
  ['parleyGreeted', '接谈寒暄', '.parley-paper', '.parley-greet-quote'],
  ['saveImport', '便携存档预检', '.save-folio', '.save-folio-import-preview'],
  ['saveImportDuplicate', '重复档案拒绝', '.save-folio', '.save-folio-import [role="alert"]'],
  ['saveDelete', '档案删除确认', '.save-folio-delete-dialog', '.save-folio-delete-dialog'],
  ['personQuestions', '人物三问分签', '.side-drawer', '#person-folio-questions'],
  ['personHistory', '人物行状分签', '.side-drawer', '#person-folio-history'],
  ['peopleNetwork', '人情关系谱', '.content-section', '#people-panel-network'],
  ['peopleCollection', '人情图鉴', '.content-section', '#people-panel-collection'],
  ['peopleGrowth', '人情成长预览', '.content-section', '#people-panel-growth'],
  ['peopleCollectionPast', '人情图鉴 · 前代空册', '.content-section', '#collection-panel-past .collection-empty-spread'],
  ['lifeGiftSecond', '礼簿 · 第二笔代往记录', '.content-section', '.gift-inspector'],
  ['atlasRouteSelected', '舆图 · 县治河湾路段', '.atlas-drawer', '.atlas-route-inspector'],
  ['atlasJourneyFerry', '舆图 · 河湾绕行样纸', '.atlas-drawer', '.journey-confirm-paper'],
  ['cityStreetTea', '城郭 · 街市茶楼联动', '.atlas-drawer', '.city-atlas[data-city-location-active="tea"][data-street-active="tea"]'],
  ['settlementTombsRecorded', '桑家庄 · 坟图夜账回查', '.settlement-scene', '[data-settlement-anchor="tombs"][aria-pressed="true"]'],
  ['briefGloss', '详文拟稿 · 横排释文', '.brief-folio', '.brief-sheet.is-gloss'],
  ['atlasFolded', '舆图 · 折页收束', '.atlas-drawer', '.atlas-map-paper[data-folded="true"]'],
  ['atlasUnknownEmpty', '舆图 · 西路旧渡未详', '.atlas-drawer', '.atlas-unknown-empty'],
  ['ferryTicketEmpty', '河湾渡口 · 渡亭空态', '.location-scene', '[data-location-anchor="ticket"][aria-pressed="true"]'],
  ['settlementSoilPlanned', '桑家庄 · 土源委牌回查', '.settlement-scene', '[data-settlement-anchor="soil"][aria-pressed="true"]'],
  ['peopleCollectionClosed', '人情图鉴 · 合册封面', '.content-section', '.silk-book-cover'],
  ['briefPetition', '文书拟稿 · 禀帖稿', '.brief-folio', '.brief-sheet[aria-label="禀帖拟稿"]'],
  ['profileWealth', '自我履历 · 银与料', '.profile-folio', '#profile-sec-wealth'],
  ['lifeAccountSelected', '生活 · 公帑账页查验', '.content-section', '.life-account-inspector'],
  ['ledgerMaterialFocus', '账房 · 未发料焦点', '.content-section', '.material-focus-paper.focus-unsent'],
  ['profileRepute', '自我履历 · 四印象', '.profile-folio', '#profile-sec-repute'],
  ['ledgerMaterialArrived', '账房 · 已到场料焦点', '.content-section', '.material-focus-paper.focus-arrived'],
  ['lifeAccountPrivate', '生活 · 私囊账页查验', '.content-section', '.life-account-inspector'],
  ['lifeHomeKitchen', '生活内宅 · 厨房门簿', '.content-section', '.space-inspector'],
  ['lifeStreetFirm', '生活街市 · 商号未接触', '.content-section', '.space-inspector[data-station-id="firm"]'],
  ['ledgerMaterialTransit', '账房 · 在途归零焦点', '.content-section', '.material-focus-paper.focus-transit'],
  ['settlementMarketUnlocked', '青石镇 · 粮行旧欠已解锁', '.settlement-scene', '[data-settlement-anchor="market"][aria-pressed="true"]'],
  ['affairsTokenCompareReordered', '政令木牌 · 并置重排', '.content-section', '.policy-compare-slots'],
  ['documentCompareReady', '呈文对勘 · 两处待提交', '.document-sheet', '.remember-button:not([disabled])'],
  ['ledgerBorrowDebtCompared', '账房 · 借领旧欠未提交', '.content-section', '.ledger-preview-note'],
  ['ledgerHearsayCompared', '账房 · 票据传闻并置', '.content-section', '.ledger-preview-note'],
  ['lifeHome', '生活内宅', '.content-section', '#life-panel-home'],
  ['lifeStreet', '生活街市', '.content-section', '#life-panel-street'],
  ['ledgerMaterial', '账房料账分签', '.content-section', '.ledger-folio-tabs[data-active="material"]'],
  ['ledgerCompare', '账房并置分签', '.content-section', '.ledger-folio-tabs[data-active="compare"]'],
  ['ledgerGapExpanded', '账房 · 差额构成展开', '.content-section', '#ledger-gap-paper'],
  ['ledgerSingleSelected', '账房 · 单项并置预览', '.content-section', '.ledger-preview-list article'],
  ['ledgerRemembered', '账房 · 两账正式入册', '.content-section', '.ledger-preview-note'],
  ['ledgerAuditedUnlock', '账房 · 审计解锁借领状', '.content-section', '.account-row:has-text("E-002")'],
  ['affairsTasks', '事务盘 · 在办', '.content-section', '#affairs-panel-tasks'],
  ['affairsStagePast', '事务盘 · 阶段回查', '.content-section', '.stage-inspector:has-text("已经走过")'],
  ['affairsStageFuture', '事务盘 · 未到阶段', '.content-section', '.stage-inspector:has-text("尚未到此")'],
  ['affairsCheckpoint', '事务盘 · 检查点展开', '.content-section', '.task-checkpoint-detail'],
  ['affairsClockEmpty', '十日时钟 · 无节点', '.content-section', '.world-day-inspector:has-text("无公开日程节点")'],
  ['affairsClockHandled', '十日时钟 · 已处理', '.content-section', '.world-day-event[data-event-state="已处理"]'],
  ['affairsClockPending', '十日时钟 · 待决', '.content-section', '.world-day-event[data-event-state="待决"]'],
  ['affairsTokens', '政令木牌 · 抽取', '.content-section', '#affairs-panel-tokens'],
  ['affairsTokenBack', '政令木牌 · 翻面', '.content-section', '#affairs-panel-tokens .policy-flip-card.is-back'],
  ['affairsTokenCompare', '政令木牌 · 并置', '.content-section', '.policy-compare-slots'],
  ['affairsOffices', '六房值房 · 工房', '.content-section', '#affairs-panel-offices'],
  ['affairsOfficePersonnel', '六房值房 · 吏房', '.content-section', '#office-tab-吏[aria-selected="true"]'],
  ['affairsOfficeRevenue', '六房值房 · 户房', '.content-section', '#office-tab-户[aria-selected="true"]'],
  ['affairsOfficeRites', '六房值房 · 礼房', '.content-section', '#office-tab-礼[aria-selected="true"]'],
  ['affairsOfficeWar', '六房值房 · 兵房', '.content-section', '#office-tab-兵[aria-selected="true"]'],
  ['affairsOfficeJustice', '六房值房 · 刑房', '.content-section', '#office-tab-刑[aria-selected="true"]'],
]
const results = []
const returnExpectations = new Map()
const check = (name, ok, detail = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({
  viewport: { width: 720, height: 900 },
  reducedMotion: 'reduce',
})
page.setDefaultTimeout(8000)

async function ready(selector) {
  await page.locator(selector).first().waitFor({ state: 'visible' })
  if (selector?.startsWith('.signing-')) return
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
}

async function inspect(width, id, label, rootSelector = null, readySelector = null) {
  const surfaceSelector = id === 'prologue' ? '.prologue' : id === 'today' ? '.scene-panel' : id === 'cases' ? '.document-sheet' : '.content-section'
  await ready(readySelector ?? rootSelector ?? surfaceSelector)
  const evidence = await page.evaluate(root => {
    const scope = root ? document.querySelector(root) : document.body
    const rootRect = root ? scope?.getBoundingClientRect() : null
    const clipped = []
    for (const el of scope?.querySelectorAll('*') ?? []) {
      const style = getComputedStyle(el)
      const rect = el.getBoundingClientRect()
      if (style.display === 'none' || style.visibility === 'hidden' || rect.width < 2 || rect.height < 2) continue
      const directText = Array.from(el.childNodes).some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim())
      if (!directText) continue
      const x = el.scrollWidth - el.clientWidth
      const y = el.scrollHeight - el.clientHeight
      const hiddenX = x > 1 && ['hidden', 'clip'].includes(style.overflowX)
      const hiddenY = y > 1 && ['hidden', 'clip'].includes(style.overflowY)
      if (!hiddenX && !hiddenY) continue
      clipped.push({
        element: `${el.tagName.toLowerCase()}.${Array.from(el.classList).join('.')}`,
        text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 60),
        x,
        y,
      })
    }
    return {
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      rootRect: rootRect ? { left: rootRect.left, right: rootRect.right } : null,
      clipped,
      overlapping: (() => {
        const footer = scope?.querySelector('.location-paper > footer')
        if (!footer) return []
        const footerRect = footer.getBoundingClientRect()
        const overlaps = []
        for (const el of scope.querySelectorAll('.location-inspector > .primary-button, .location-inspector > .outline-button, .location-presence')) {
          const inspector = el.closest('.location-inspector')
          if (inspector && getComputedStyle(inspector).overflowY !== 'visible') continue
          const rect = el.getBoundingClientRect()
          const x = Math.min(rect.right, footerRect.right) - Math.max(rect.left, footerRect.left)
          const y = Math.min(rect.bottom, footerRect.bottom) - Math.max(rect.top, footerRect.top)
          if (x > 1 && y > 1) overlaps.push({ element: el.className, x, y })
        }
        return overlaps
      })(),
    }
  }, rootSelector)
  const rootInViewport = !evidence.rootRect || (evidence.rootRect.left >= -1 && evidence.rootRect.right <= width + 1)
  const invalidText = id === 'summary' && (await page.locator(rootSelector).innerText()).includes('undefined')
  const nativeFileExposed = ['saveImport', 'saveImportDuplicate'].includes(id) && await page.locator('.save-folio-import input[type="file"]').evaluate(element => {
    const style = getComputedStyle(element)
    const rect = element.getBoundingClientRect()
    return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 2 && rect.height > 2
  })
  const dynamicState = await page.evaluate(({ id, expectedReturn }) => {
    const last = selector => {
      const nodes = document.querySelectorAll(selector)
      return nodes[nodes.length - 1]
    }
    const intelReturn = (filter, recordText) => {
      const drawer = last('.intelligence-drawer')
      const scroll = drawer?.querySelector('.drawer-scroll')
      const selected = drawer?.querySelector('.knowledge-legend button[aria-pressed="true"]')
      const records = drawer?.querySelector('.intelligence-records')
      return {
        ok: Boolean(drawer && selected?.textContent.includes(filter) && records?.textContent.includes(recordText)
          && document.activeElement === selected && scroll?.dataset.scrollRestored === 'done'
          && Math.abs(scroll.scrollTop - expectedReturn) <= 2),
        filter, recordText, focused: document.activeElement === selected,
        scrollTop: scroll?.scrollTop, expectedReturn, restored: scroll?.dataset.scrollRestored,
      }
    }
    if (id === 'evidencePinExpanded') {
      const board = last('.evidence-board')
      const pin = board?.querySelector('.chain-source-pin')
      const source = pin?.querySelector('p')
      return { ok: pin?.open === true && source?.textContent.includes('主簿掌管 · 库房调阅'), open: pin?.open, source: source?.textContent }
    }
    if (id === 'evidenceCardExpanded') {
      const card = last('[data-chain-id="E-001"] .chain-card')
      const inspector = last('#chain-inspector')
      return { ok: card?.getAttribute('aria-expanded') === 'true' && card?.classList.contains('is-open') && inspector?.textContent.includes('原证查验 / E-001') && inspector?.textContent.includes('库房账册'), expanded: card?.getAttribute('aria-expanded'), inspector: inspector?.textContent }
    }
    if (id === 'evidenceLedgerSelected') {
      const selected = last('.account-row[aria-pressed="true"]')
      const chip = last('.return-chip')
      return { ok: selected?.textContent.includes('E-001') && selected?.textContent.includes('库房账册') && chip?.getAttribute('aria-label')?.includes('回到证据板') && chip?.textContent.includes('回查 · 账房 · E-001'), selected: selected?.textContent, returnLabel: chip?.getAttribute('aria-label') }
    }
    if (id === 'evidenceLedgerReturned') {
      const board = last('.evidence-board')
      const card = board?.querySelector('[data-chain-id="E-001"] .chain-card')
      const scroll = board?.querySelector('.evidence-scroll')
      return { ok: Boolean(board && card?.getAttribute('aria-expanded') === 'true' && board.querySelector('#chain-inspector') && document.activeElement === card && scroll?.dataset.scrollRestored === 'done' && Math.abs(scroll.scrollTop - expectedReturn) <= 2), expanded: card?.getAttribute('aria-expanded'), focused: document.activeElement === card, scrollTop: scroll?.scrollTop, expectedReturn, restored: scroll?.dataset.scrollRestored }
    }
    if (id === 'intelPinSelected') {
      const drawer = last('.intelligence-drawer')
      const selected = drawer?.querySelector('.knowledge-legend button[aria-pressed="true"]')
      const pins = Array.from(drawer?.querySelectorAll('.clue-source') ?? [])
      const focused = pins.find(pin => document.activeElement === pin)
      return { ok: selected?.textContent.includes('存疑') && focused?.textContent.includes('来源 东堤呈文对勘') && pins.filter(pin => pin.tabIndex === 0).length === 1 && focused?.tabIndex === 0, filter: selected?.textContent, focused: focused?.textContent, tabStops: pins.filter(pin => pin.tabIndex === 0).length }
    }
    if (id === 'intelDocumentSelected') {
      const panel = last('#document-panel')
      const selected = Array.from(panel?.querySelectorAll('.compare-row button.selected[aria-pressed="true"]') ?? [])
      const chip = last('.return-chip')
      return { ok: panel?.getAttribute('data-doc-mode') === 'compare' && last('#document-tab-compare')?.getAttribute('aria-selected') === 'true' && selected.length === 2 && selected[0]?.textContent.includes('堤土未实所致') && selected[1]?.textContent.includes('闸底情形未明，须探挖勘明') && panel?.getAttribute('data-review-group') === 'cause' && chip?.textContent.includes('回查 · 文书'), selected: selected.map(item => item.textContent), focus: panel?.getAttribute('data-review-group'), returnLabel: chip?.getAttribute('aria-label') }
    }
    if (id === 'intelDocumentReturned') return intelReturn('存疑', 'C-1')
    if (id === 'intelLedgerSelected') {
      const selected = last('.account-row[aria-pressed="true"]')
      const chip = last('.return-chip')
      return { ok: selected?.textContent.includes('E-001') && selected?.textContent.includes('库房账册') && chip?.textContent.includes('回查 · 账房 · E-001'), selected: selected?.textContent, returnLabel: chip?.getAttribute('aria-label') }
    }
    if (id === 'intelLedgerReturned') return intelReturn('已核实', 'F-005')
    if (id === 'intelRiverSelected') {
      const seep = last('.hotspot-seep')
      const chip = last('.return-chip')
      return { ok: seep?.textContent.includes('探挖记录 E-007') && seep?.textContent.includes('闸底淘空三尺') && chip?.textContent.includes('回查 · 东堤 · E-007'), hotspot: seep?.textContent, returnLabel: chip?.getAttribute('aria-label') }
    }
    if (id === 'intelRiverReturned') return intelReturn('存疑', 'C-5')
    if (id === 'evidencePartialUnlock') {
      const board = last('.evidence-board')
      const first = board?.querySelector('[data-chain-id="E-001"] .chain-card')
      const second = board?.querySelector('[data-chain-id="E-002"] .chain-card')
      const third = board?.querySelector('[data-chain-id="E-003"] .chain-card')
      const questions = board?.querySelectorAll('.chain-questions article')
      return { ok: Boolean(board && first && !first.disabled && second && !second.disabled && second.textContent.includes('已取得') && third?.disabled === true && board.querySelector('[data-chain-id="E-003"] .chain-source-pin p')?.textContent.includes('尚未接触') && board.querySelector('.chain-note')?.textContent.includes('已解锁 2 / 3 件') && questions?.length === 1 && board.querySelector('.comparison-list .chain-empty')), unlocked: board?.querySelector('.chain-note')?.textContent, questions: questions?.length }
    }
    if (id === 'evidenceRovingEnd') {
      const board = last('.evidence-board')
      const card = board?.querySelector('[data-chain-id="E-003"] .chain-card')
      const node = board?.querySelector('[data-chain-id="E-003"]')
      const ledgerLink = Array.from(board?.querySelectorAll('.source-correspondence-grid button') ?? []).find(item => item.textContent.includes('账房'))
      return { ok: Boolean(board && card && document.activeElement === card && card.getAttribute('aria-expanded') === 'false' && board.getAttribute('data-source-focus') === 'E-003' && node?.classList.contains('is-source-linked') && board.querySelector('.source-correspondence')?.getAttribute('data-source-path') === 'ledger' && ledgerLink?.classList.contains('is-linked') && ledgerLink.textContent.includes('E-003 原账回查')), focus: board?.getAttribute('data-source-focus'), path: board?.querySelector('.source-correspondence')?.getAttribute('data-source-path') }
    }
    if (id === 'evidenceComparisonFocused') {
      const board = last('.evidence-board')
      const card = board?.querySelector('.comparison-card[data-comparison-id="B-1"]')
      const link = card?.querySelector('.text-link')
      const documentLink = Array.from(board?.querySelectorAll('.source-correspondence-grid button') ?? []).find(item => item.textContent.includes('案卷'))
      return { ok: Boolean(card?.classList.contains('is-source-linked') && link && document.activeElement === link && link.textContent.includes('回呈文对勘') && board?.querySelector('.source-correspondence')?.getAttribute('data-source-path') === 'document' && documentLink?.classList.contains('is-linked') && documentLink.textContent.includes('1 条疑点可回查')), path: board?.querySelector('.source-correspondence')?.getAttribute('data-source-path'), focused: link?.textContent }
    }
    if (id === 'ledgerGapExpanded') {
      const toggle = last('.ledger-gap-toggle')
      const paper = last('#ledger-gap-paper')
      const rows = paper?.querySelectorAll('.ledger-gap-rows li')
      return { ok: toggle?.getAttribute('aria-expanded') === 'true' && toggle.textContent.includes('收起差额构成') && paper?.getAttribute('aria-label') === '差额三百两构成 · 只读' && rows?.length === 3 && paper.textContent.includes('4,500') && paper.textContent.includes('4,200') && paper.textContent.includes('差额 · 尚无科目') && paper.textContent.includes('去并置这两项') && paper.textContent.includes('打开证据链'), rows: rows?.length }
    }
    if (id === 'ledgerSingleSelected') {
      const selected = last('.account-row[aria-pressed="true"]')
      const preview = last('.ledger-selection-preview')
      const button = last('.ledger-compare-button')
      return { ok: selected?.textContent.includes('E-001') && selected?.textContent.includes('库房账册') && selected.querySelector('.account-order')?.textContent === '1' && preview?.querySelector('header > span')?.textContent.includes('1 / 3') && preview.querySelectorAll('.ledger-preview-list article').length === 1 && preview.querySelector('.selection-placeholder')?.textContent.includes('再择一项') && button?.disabled === true && button.textContent.includes('再选一项，开始对勘') && !preview.querySelector('.ledger-preview-note'), selected: selected?.textContent, preview: preview?.querySelector('header > span')?.textContent }
    }
    if (id === 'ledgerRemembered') {
      const selected = Array.from(document.querySelectorAll('.account-row[aria-pressed="true"]'))
      const preview = last('.ledger-selection-preview')
      const button = last('.ledger-compare-button')
      return { ok: selected.length === 2 && selected.some(item => item.textContent.includes('E-001')) && selected.some(item => item.textContent.includes('E-002')) && preview?.querySelector('header > span')?.textContent.includes('2 / 3') && preview.querySelector('.ledger-preview-note')?.textContent.includes('同是三百两 一记运输损耗 一记垫付工食 名目仍待核') && button?.disabled === true && button.textContent.includes('疑点已入台账'), selected: selected.map(item => item.textContent), note: preview?.querySelector('.ledger-preview-note')?.textContent }
    }
    if (id === 'ledgerAuditedUnlock') {
      const row = Array.from(document.querySelectorAll('.account-row')).find(item => item.textContent.includes('E-002'))
      const audit = Array.from(document.querySelectorAll('.ledger-head-actions button')).find(item => item.textContent.includes('旧册'))
      return { ok: Boolean(row && !row.disabled && row.textContent.includes('主簿借领三百两') && row.textContent.includes('垫付上年夫役工食') && audit?.textContent.includes('旧册已细查') && document.querySelector('.app-shell')?.getAttribute('data-period') === '午'), period: document.querySelector('.app-shell')?.getAttribute('data-period'), audit: audit?.textContent }
    }
    if (id === 'epilogueDeedExpanded') {
      const ledgerButton = Array.from(document.querySelectorAll('.deeds-timeline button[aria-controls]')).find(item => item.getAttribute('aria-controls') === 'deed-ledger')
      const arrivalButton = Array.from(document.querySelectorAll('.deeds-timeline button[aria-controls]')).find(item => item.getAttribute('aria-controls') === 'deed-arrival')
      const detail = last('#deed-ledger')
      return { ok: ledgerButton?.getAttribute('aria-expanded') === 'true' && arrivalButton?.getAttribute('aria-expanded') === 'false' && detail?.textContent.includes('据 · E-002 主簿借领状') && detail.textContent.includes('是否与粮商旧欠同属一笔') && detail.querySelector('.career-locate')?.textContent.includes('回证据'), expanded: ledgerButton?.getAttribute('aria-expanded'), arrival: arrivalButton?.getAttribute('aria-expanded') }
    }
    if (id === 'epilogueReadAcrossExpanded') {
      const section = last('.read-across.is-page')
      const toggle = section?.querySelector('.read-across-longbar button')
      const clues = section?.querySelectorAll('.read-across-col.is-clue li')
      const gifts = section?.querySelectorAll('.read-across-col.is-gift li')
      return { ok: section?.getAttribute('data-readacross-long') === 'true' && section.getAttribute('data-readacross-expanded') === 'true' && toggle?.getAttribute('aria-expanded') === 'true' && toggle.textContent.includes('收起余下') && clues?.length === 5 && gifts?.length === 2 && section.querySelector('.read-across-col.is-clue')?.textContent.includes('C-5') && section.querySelector('.read-across-col.is-clue')?.textContent.includes('E-007 探挖记录') && section.querySelector('.read-across-col.is-clue')?.textContent.includes('旧闸底淘空三尺'), clues: clues?.length, gifts: gifts?.length }
    }
    if (id === 'epilogueLedgerReturned') {
      const tab = last('#career-tab-legacy')
      const panel = last('#career-panel-legacy')
      const visibleChip = Array.from(document.querySelectorAll('.return-chip')).some(item => item.getClientRects().length > 0)
      return { ok: tab?.getAttribute('aria-selected') === 'true' && Boolean(panel) && document.activeElement === tab && !visibleChip && panel.textContent.includes('册子合上以后，账还在走'), focused: document.activeElement === tab, chipVisible: visibleChip }
    }
    if (id === 'todayOutcome') {
      const slip = last('.outcome-slip')
      return { ok: slip?.getAttribute('aria-label') === '验收已下' && slip?.classList.contains('grade-合龙') && slip.textContent.includes('验收已下') && slip.textContent.includes('合龙') && slip.textContent.includes('展开因果纸') && slip.querySelector('img')?.getAttribute('alt') === '东堤抢护现场', grade: slip?.className, text: slip?.textContent }
    }
    if (id === 'peopleDebtFocused') {
      const entry = last('.debt-entry[data-person-id="xiancheng"]')
      const slip = last('.debt-return-slip')
      return { ok: entry?.getAttribute('data-debt-focus') === 'true' && entry.textContent.includes('林绍棠') && entry.textContent.includes('从人情谱来') && entry.querySelector('i')?.getAttribute('aria-label') === '1 笔' && slip?.textContent.includes('人情谱') && slip.textContent.includes('林绍棠') && slip.textContent.includes('名目'), focused: entry?.getAttribute('data-debt-focus'), returnLabel: slip?.textContent }
    }
    if (id === 'briefImpeach') {
      const tab = Array.from(document.querySelectorAll('.brief-tabs [role="tab"]')).find(item => item.textContent.includes('揭'))
      const sheet = last('.brief-sheet[aria-label="揭拟稿"]')
      return { ok: tab?.getAttribute('aria-selected') === 'true' && sheet?.textContent.includes('拟稿 · 未入卷') && sheet.textContent.includes('为特参书办失察事') && sheet.textContent.includes('闸底实已淘空三尺'), selected: tab?.textContent, mark: sheet?.querySelector('.brief-mark')?.textContent }
    }
    if (id === 'profileAccum') {
      const anchor = Array.from(document.querySelectorAll('.profile-anchors button')).find(item => item.textContent.includes('积累'))
      const section = last('#profile-sec-accum')
      const groups = Array.from(section?.querySelectorAll('.profile-accum-group') ?? [])
      const labels = groups.map(group => group.querySelector('.profile-accum-label')?.textContent)
      const rect = section?.getBoundingClientRect()
      return { ok: anchor?.getAttribute('aria-current') === 'true' && anchor?.classList.contains('active') && Boolean(section) && rect?.top >= -1 && rect?.top < window.innerHeight && labels.join(',') === '入卷,记疑,并置,接触,证据,处事' && groups.find(group => group.textContent.includes('接触'))?.getAttribute('aria-label')?.includes('接触 6'), labels, top: rect?.top, asked: groups.find(group => group.textContent.includes('接触'))?.getAttribute('aria-label') }
    }
    if (id === 'peopleCollectionPast') {
      const tab = last('#collection-tab-past')
      const panel = last('#collection-panel-past')
      const empty = panel?.querySelector('.collection-empty-spread')
      return { ok: tab?.getAttribute('aria-selected') === 'true' && Boolean(empty) && empty.textContent.includes('卷二 / 前代') && empty.textContent.includes('尚无收录') && empty.textContent.includes('空白册页也是知情边界'), selected: tab?.getAttribute('aria-selected'), text: empty?.textContent }
    }
    if (id === 'lifeGiftSecond') {
      const entries = Array.from(document.querySelectorAll('.gift-entry'))
      const selected = entries[1]
      const inspector = last('.gift-inspector')
      return { ok: selected?.getAttribute('aria-pressed') === 'true' && selected.textContent.includes('县丞代往，备礼六两') && inspector?.textContent.includes('原簿摘录 / 第 02 笔') && inspector.textContent.includes('桑宅接风宴 · 县丞代往，备礼六两'), selected: selected?.textContent, inspector: inspector?.textContent }
    }
    if (id === 'atlasRouteSelected') {
      const route = last('.atlas-route[aria-label="查验路段 县治—河湾"]')
      const inspector = last('.atlas-route-inspector')
      return { ok: route?.classList.contains('selected') && inspector?.textContent.includes('路段查验 / county-ferry') && inspector.textContent.includes('县治—河湾') && inspector.textContent.includes('渡票、脚夫；雨天停摆') && inspector.textContent.includes('选中不等于签下行程'), route: route?.getAttribute('aria-label'), inspector: inspector?.textContent }
    }
    if (id === 'atlasJourneyFerry') {
      const option = Array.from(document.querySelectorAll('.journey-route-options button')).find(item => item.textContent.includes('绕河湾'))
      const paper = last('.journey-confirm-paper')
      return { ok: option?.getAttribute('aria-pressed') === 'true' && paper?.textContent.includes('行程样纸 / 河湾绕行') && paper.textContent.includes('未详 · 不填数') && paper.textContent.includes('雨天停摆（样本字段）'), selected: option?.textContent, paper: paper?.textContent }
    }
    if (id === 'cityStreetTea') {
      const atlas = last('.city-atlas')
      const location = atlas?.querySelector('[data-city-location="tea"]')
      const street = atlas?.querySelector('[data-street-id="tea"]')
      return { ok: atlas?.getAttribute('data-city-location-active') === 'tea' && atlas.getAttribute('data-street-active') === 'tea' && location?.getAttribute('aria-pressed') === 'true' && street?.getAttribute('aria-pressed') === 'true' && atlas.textContent.includes('P-006 转述') && atlas.textContent.includes('茶楼转述 · 来源待查'), location: location?.getAttribute('aria-pressed'), street: street?.getAttribute('aria-pressed') }
    }
    if (id === 'settlementTombsRecorded') {
      const scene = last('.settlement-scene')
      const anchor = scene?.querySelector('[data-settlement-anchor="tombs"]')
      return { ok: scene?.getAttribute('data-location') === 'manor' && anchor?.getAttribute('aria-pressed') === 'true' && scene.textContent.includes('接风宴取舍已经留痕') && scene.textContent.includes('2 笔夜事件记录'), anchor: anchor?.getAttribute('aria-pressed'), text: scene?.textContent }
    }
    if (id === 'worldExposureExpanded') {
      const toggle = last('.world-exposure-toggle')
      const sheet = last('#world-exposure-sheet')
      return { ok: toggle?.getAttribute('aria-expanded') === 'true' && toggle.getAttribute('aria-controls') === 'world-exposure-sheet' && sheet?.textContent.includes('在场 · 本局事实') && sheet.textContent.includes('工头 堡夫 巡堤河兵') && sheet.textContent.includes('你所知 · 本局事实') && sheet.textContent.includes('上游三日雨 水位暴涨') && sheet.textContent.includes('私密 / 目睹 / 文书 / 公开'), expanded: toggle?.getAttribute('aria-expanded'), text: sheet?.textContent }
    }
    if (id === 'dossierOutcome') {
      const folio = last('.dossier-folio')
      const selected = Array.from(folio?.querySelectorAll('[data-entry-id="outcome"][aria-pressed="true"]') ?? [])
      const outcome = folio?.querySelector('.dossier-outcome')
      const action = Array.from(folio?.querySelectorAll('.dossier-inspector-actions button') ?? []).find(item => item.textContent.includes('回考语行状'))
      return { ok: folio?.getAttribute('data-dossier-entry') === 'outcome' && selected.length === 2 && outcome?.textContent.includes('第4日 · 验收') && outcome.textContent.includes('合龙') && outcome.textContent.includes('堤身稳 闸底已固') && action?.disabled === false, selected: selected.length, outcome: outcome?.textContent }
    }
    if (id === 'powerStudy') {
      const folio = last('.pw-folio')
      const tab = folio?.querySelector('#pw-seat-study')
      const rows = Array.from(folio?.querySelectorAll('.pw-row') ?? [])
      const audit = rows.find(row => row.textContent.includes('调阅旧册'))
      const night = rows.find(row => row.textContent.includes('夜不入库'))
      const blocked = Array.from(folio?.querySelectorAll('.pw-action.is-blocked') ?? []).find(item => item.textContent.includes('书办夜入内堂'))
      return { ok: folio?.getAttribute('data-seat') === 'study' && tab?.getAttribute('aria-selected') === 'true' && folio.textContent.includes('官 · 私第（非公堂）') && folio.textContent.includes('县衙 · 内宅书房') && audit?.getAttribute('data-state') === 'ready' && audit.textContent.includes('E-002 可回账房并置') && night?.getAttribute('data-state') === 'risk' && night.textContent.includes('主簿已经知道') && blocked?.textContent.includes('夜间传唤无案由，内堂也不是录供之处') && blocked.textContent.includes('明日正堂传询，书办录供入卷'), seat: folio?.getAttribute('data-seat'), audit: audit?.getAttribute('data-state'), night: night?.getAttribute('data-state') }
    }
    if (id === 'archiveZhubuHistory') {
      const archive = last('.person-archive[data-person-id="zhubu"]')
      const title = archive?.querySelector('.archive-title')
      const chip = archive?.querySelector('.archive-chip.is-link')
      return { ok: title?.textContent.includes('历史与公文') && document.activeElement === title && archive?.textContent.includes('你夜查旧册 他的借领状出了库房') && archive.textContent.includes('你正式问了他一回 说法已入情报台账') && chip?.textContent.includes('E-002 · 回证据链') && chip?.disabled === false, focused: document.activeElement === title, evidence: chip?.textContent }
    }
    if (id === 'briefGloss') {
      const sheet = last('.brief-sheet.is-gloss')
      const toggle = Array.from(document.querySelectorAll('.brief-actions button')).find(item => item.textContent.includes('看竖排原件'))
      return { ok: sheet?.getAttribute('aria-label') === '详文拟稿' && Boolean(sheet.querySelector('.brief-gloss')) && !sheet.querySelector('.brief-vertical') && toggle?.getAttribute('aria-pressed') === 'true' && sheet.textContent.includes('拟稿 · 未入卷') && sheet.textContent.includes('闸底情形尚未探挖，未敢遽断工法') && sheet.textContent.includes('当经雇募夫役30名，拨秫秸8垛') && sheet.textContent.includes('委赵九河主办'), pressed: toggle?.getAttribute('aria-pressed') }
    }
    if (id === 'atlasFolded') {
      const paper = last('.atlas-map-paper')
      const toggle = paper?.querySelector('.atlas-fold-toggle')
      return { ok: paper?.getAttribute('data-folded') === 'true' && toggle?.getAttribute('aria-pressed') === 'true' && toggle.textContent.includes('展卷') && Boolean(paper.querySelector('.atlas-route-network')), folded: paper?.getAttribute('data-folded'), label: toggle?.textContent }
    }
    if (id === 'atlasUnknownEmpty') {
      const node = last('[data-node-id="unknown"]')
      const inspector = last('.atlas-node-inspector')
      const empty = inspector?.querySelector('.atlas-unknown-empty')
      return { ok: node?.getAttribute('aria-pressed') === 'true' && node?.classList.contains('is-unknown') && node?.classList.contains('selected') && inspector?.textContent.includes('西路旧渡') && inspector.textContent.includes('未详') && empty?.textContent.includes('此处没有可核验的图注与路程') && empty.textContent.includes('不补全地名由来、人物、资源或路线') && !inspector.querySelector('.primary-button'), selected: node?.getAttribute('aria-pressed'), text: empty?.textContent }
    }
    if (id === 'ferryTicketEmpty') {
      const scene = last('.location-scene')
      const anchor = scene?.querySelector('[data-location-anchor="ticket"]')
      const empty = scene?.querySelector('.location-empty')
      return { ok: scene?.getAttribute('data-location') === 'ferry' && anchor?.getAttribute('aria-pressed') === 'true' && scene.textContent.includes('地点查验 / 渡亭') && empty?.textContent.includes('渡票与船期未详') && empty.textContent.includes('本局没有可核验来源') && empty.textContent.includes('不生成价格、数量、营业状态或可用行程'), selected: anchor?.getAttribute('aria-pressed'), text: empty?.textContent }
    }
    if (id === 'settlementSoilPlanned') {
      const scene = last('.settlement-scene')
      const anchor = scene?.querySelector('[data-settlement-anchor="soil"]')
      const action = Array.from(scene?.querySelectorAll('button') ?? []).find(item => item.textContent.includes('回抢护委牌'))
      return { ok: scene?.getAttribute('data-location') === 'manor' && anchor?.getAttribute('aria-pressed') === 'true' && scene.textContent.includes('抢护委牌已经签押') && scene.textContent.includes('赵九河主办 · 料8垛 · 夫30人 · 县丞会勘 · 工头监作') && scene.textContent.includes('原委牌已入卷') && Boolean(action), selected: anchor?.getAttribute('aria-pressed') }
    }
    if (id === 'peopleCollectionClosed') {
      const stage = last('#collection-panel-contemporary')
      const toggle = last('.collection-book-toggle')
      const cover = stage?.querySelector('.silk-book-cover')
      return { ok: stage?.classList.contains('is-closed') && toggle?.getAttribute('aria-pressed') === 'false' && toggle.textContent.includes('启册') && cover?.getAttribute('aria-label') === '开启当世人杰册' && cover.textContent.includes('当世') && cover.textContent.includes('人杰册') && cover.textContent.includes('所遇 所事 所受其影响') && cover.textContent.includes('绢面装帧 · 点按启册'), pressed: toggle?.getAttribute('aria-pressed'), cover: cover?.getAttribute('aria-label') }
    }
    if (id === 'documentCompareFocused') {
      const sheet = last('.document-sheet')
      const panel = sheet?.querySelector('#document-panel')
      const row = panel?.querySelector('.compare-row.is-focused')
      const selected = row?.querySelector('button[aria-pressed="true"]')
      return { ok: sheet?.getAttribute('data-review-focus') === 'scope-initial' && panel?.getAttribute('data-review-group') === 'scope' && last('#document-tab-compare')?.getAttribute('aria-selected') === 'true' && row?.querySelector(':scope > span')?.textContent.includes('险工范围') && selected?.textContent.includes('堤身渗水，约四十步') && panel.querySelector('.compare-intro span')?.textContent.includes('已选 1 / 3 处'), focus: sheet?.getAttribute('data-review-focus'), selected: selected?.textContent, count: panel?.querySelector('.compare-intro span')?.textContent }
    }
    if (id === 'dossierReviewSelected') {
      const folio = last('.dossier-folio')
      const selected = Array.from(folio?.querySelectorAll('[data-entry-id="review"][aria-pressed="true"]') ?? [])
      const slips = Array.from(folio?.querySelectorAll('.dossier-action-slips > span') ?? [])
      const action = Array.from(folio?.querySelectorAll('.dossier-inspector-actions button') ?? []).find(item => item.textContent.includes('回上宪来文'))
      return { ok: folio?.getAttribute('data-dossier-entry') === 'review' && selected.length === 2 && slips.length === 4 && ['委员覆勘', '调卷传询', '考语', '揭参'].every(name => slips.some(slip => slip.textContent.includes(name) && slip.textContent.includes('已入卷'))) && action?.textContent.includes('回上宪来文'), selected: selected.length, slips: slips.map(item => item.textContent) }
    }
    if (id === 'ruleClauseSelected') {
      const folio = last('.rb-folio')
      const volume = folio?.querySelector('#rb-volume-ledger')
      const clause = folio?.querySelector('#rb-clause-ledger-cause')
      const correspondence = folio?.querySelector('.rb-correspondence')
      const lines = Array.from(correspondence?.querySelectorAll('.rb-projection-line') ?? [])
      return { ok: folio?.getAttribute('data-volume') === 'ledger' && volume?.getAttribute('aria-selected') === 'true' && clause?.getAttribute('aria-pressed') === 'true' && correspondence?.querySelector('h3')?.textContent.includes('因果要能复述') && lines.length === 3 && lines[0]?.textContent.includes('验收') && lines[0].textContent.includes('第四日 · 合龙') && lines[1]?.textContent.includes('堤身稳 闸底已固') && lines[2]?.textContent.includes('3 条因素在题销册'), volume: folio?.getAttribute('data-volume'), lines: lines.map(item => item.textContent) }
    }
    if (id === 'powerEchoOutcome') {
      const folio = last('.pw-folio')
      const tab = folio?.querySelector('#pw-echo-tab-outcome')
      const echo = folio?.querySelector('.pw-echo')
      const audiences = Array.from(echo?.querySelectorAll('.pw-audience') ?? [])
      const byName = name => audiences.find(item => item.getAttribute('aria-label') === `${name}受众`)
      return { ok: tab?.getAttribute('aria-selected') === 'true' && echo?.querySelector('.pw-block-head h3')?.textContent.includes('同一次验收，四种人各自留下什么') && echo.querySelector('.pw-echo-event')?.textContent.includes('合龙 · 堤身稳 闸底已固') && audiences.length === 4 && byName('上司')?.textContent.includes('认可') && byName('上司').textContent.includes('勘报与题销同到，闸底有复核') && byName('同僚')?.textContent.includes('未详') && byName('士绅')?.textContent.includes('未详') && byName('百姓')?.textContent.includes('认可') && byName('百姓').textContent.includes('堡夫开始传唱你的名字'), audiences: audiences.map(item => item.textContent) }
    }
    if (id === 'archiveTraits') {
      const archive = last('.person-archive[data-person-id="zhubu"]')
      const title = archive?.querySelector('.archive-title')
      const radars = Array.from(archive?.querySelectorAll('.panel-radars svg') ?? [])
      const questions = archive?.querySelector('.archive-questions')
      const fear = archive?.querySelector('.fear-note p')
      return { ok: title?.textContent.includes('能力 · 性格 · 身体') && document.activeElement === title && radars.length === 2 && radars.some(item => item.getAttribute('aria-label') === '能力') && radars.some(item => item.getAttribute('aria-label') === '动机') && ['能不能做', '愿不愿做', '敢不敢做'].every(text => questions?.textContent.includes(text)) && fear?.textContent.includes('最怕那张借领状离开库房，被与粮商旧欠放在一起看'), focused: document.activeElement === title, radars: radars.map(item => item.getAttribute('aria-label')) }
    }
    if (id === 'banquetDaytimeBlocked') {
      const modal = last('.banquet-modal')
      const why = modal?.querySelector('.rb-why-not')
      const options = Array.from(modal?.querySelectorAll('.banquet-options > button') ?? [])
      return { ok: modal?.getAttribute('role') === 'dialog' && why?.getAttribute('aria-label') === '为什么不能 · 此刻不能定宴' && why.textContent.includes('现在是「晨」') && why.textContent.includes('桑宅接风宴入夜才能作决定') && why.textContent.includes('先读三择，入夜后再点选') && options.length === 3 && options.every(option => option.disabled === true), disabled: options.map(option => option.disabled), why: why?.textContent }
    }
    if (id === 'briefPetition') {
      const tab = Array.from(document.querySelectorAll('.brief-tabs [role="tab"]')).find(item => item.textContent.includes('禀帖'))
      const sheet = last('.brief-sheet[aria-label="禀帖拟稿"]')
      return { ok: tab?.getAttribute('aria-selected') === 'true' && sheet?.textContent.includes('拟稿 · 未入卷') && sheet.textContent.includes('卑职谨禀大人钧座') && sheet.textContent.includes('东堤渗水一事，已于第一日午先抢后报') && sheet.textContent.includes('委员勘报已至，与探挖相合，谨候验收题销') && sheet.textContent.includes('永济县知县 · 第八日'), selected: tab?.textContent }
    }
    if (id === 'profileWealth') {
      const anchor = Array.from(document.querySelectorAll('.profile-anchors button')).find(item => item.textContent.includes('财'))
      const section = last('#profile-sec-wealth')
      const rect = section?.getBoundingClientRect()
      const material = Array.from(section?.querySelectorAll('.profile-material b') ?? []).map(item => item.textContent)
      return { ok: anchor?.getAttribute('aria-current') === 'true' && anchor?.classList.contains('active') && Boolean(section) && rect?.top >= -1 && rect?.top < window.innerHeight && section.textContent.includes('银与料，各有来路') && section.querySelector('.profile-purse')?.textContent.includes('54') && material.join(',') === '40,0,10' && section.querySelector('.profile-gift')?.textContent.includes('2 笔'), material, top: rect?.top }
    }
    if (id === 'lifeAccountSelected') {
      const button = Array.from(document.querySelectorAll('.life-account-button')).find(item => item.textContent.includes('公帑'))
      const inspector = last('.life-account-inspector')
      return { ok: button?.getAttribute('aria-pressed') === 'true' && inspector?.querySelector('header > span')?.textContent.includes('公帑 · 账页查验') && inspector.textContent.includes('账面四千五百 实收四千二百 差额三百只记作差额 不用生活账替证据定性') && inspector.textContent.includes('E-001 / 账房三数'), selected: button?.getAttribute('aria-pressed'), text: inspector?.textContent }
    }
    if (id === 'ledgerMaterialFocus') {
      const tabs = last('.ledger-folio-tabs')
      const segment = Array.from(document.querySelectorAll('.material-segment')).find(item => item.textContent.includes('未发'))
      const paper = last('.material-focus-paper.focus-unsent')
      return { ok: tabs?.getAttribute('data-active') === 'material' && segment?.getAttribute('aria-pressed') === 'true' && segment.textContent.includes('10') && paper?.textContent.includes('未发 · 10 垛') && paper.textContent.includes('未发料仍系于粮商旧欠 不提前写成已经到场或已经使用') && paper.textContent.includes('E-003 / 粮商旧欠票据'), selected: segment?.getAttribute('aria-pressed'), text: paper?.textContent }
    }
    if (id === 'dossierEvidenceSelected') {
      const folio = last('.dossier-folio')
      const selected = Array.from(folio?.querySelectorAll('[data-entry-id="evidence"][aria-pressed="true"]') ?? [])
      const comparisons = folio?.querySelector('.dossier-comparison-list')
      const action = Array.from(folio?.querySelectorAll('.dossier-inspector-actions button') ?? []).find(item => item.textContent.includes('回证据并置'))
      return { ok: folio?.getAttribute('data-dossier-entry') === 'evidence' && selected.length === 2 && comparisons?.textContent.includes('B-1 · cause-initial / cause-final') && action?.disabled === false, selected: selected.length, comparisons: comparisons?.textContent }
    }
    if (id === 'ruleLongActionSelected') {
      const folio = last('.rb-folio')
      const volume = folio?.querySelector('#rb-volume-time')
      const clause = folio?.querySelector('#rb-clause-time-long')
      const lines = Array.from(folio?.querySelectorAll('.rb-correspondence .rb-projection-line') ?? [])
      return { ok: folio?.getAttribute('data-volume') === 'time' && volume?.getAttribute('aria-selected') === 'true' && clause?.getAttribute('aria-pressed') === 'true' && lines.length === 3 && lines[0]?.textContent.includes('发起') && lines[0].textContent.includes('第一日 · 午') && lines[1]?.textContent.includes('赵九河 · 料 8 垛 · 夫 30 人') && lines[2]?.textContent.includes('第四日 合龙'), volume: folio?.getAttribute('data-volume'), lines: lines.map(item => item.textContent) }
    }
    if (id === 'powerEchoPlan') {
      const folio = last('.pw-folio')
      const tab = folio?.querySelector('#pw-echo-tab-plan')
      const echo = folio?.querySelector('.pw-echo')
      const audiences = Array.from(echo?.querySelectorAll('.pw-audience') ?? [])
      const byName = name => audiences.find(item => item.getAttribute('aria-label') === `${name}受众`)
      return { ok: tab?.getAttribute('aria-selected') === 'true' && echo?.querySelector('.pw-block-head h3')?.textContent.includes('同一道委牌，四种人各自看见什么') && echo.querySelector('.pw-echo-event')?.textContent.includes('赵九河主办 · 料8垛 · 夫30人') && audiences.length === 4 && byName('上司')?.textContent.includes('认可') && byName('上司').textContent.includes('委员已赴堤，勘报与你探挖相合') && byName('同僚')?.textContent.includes('认可') && byName('同僚').textContent.includes('县丞在委牌上签了会勘，责任共担') && byName('士绅')?.textContent.includes('未详') && byName('士绅').textContent.includes('委牌未涉土源，士绅尚不知此事') && byName('百姓')?.textContent.includes('怨') && byName('百姓').textContent.includes('点卯时议论上年工食未清'), audiences: audiences.map(item => item.textContent) }
    }
    if (id === 'archiveZhubuPlayer') {
      const archive = last('.person-archive[data-person-id="zhubu"]')
      const title = archive?.querySelector('.archive-title')
      const tokens = Array.from(archive?.querySelectorAll('.archive-tokens .archive-chip') ?? []).map(item => item.textContent)
      const claim = archive?.querySelector('.obtained-claim')
      return { ok: title?.textContent.includes('玩家关系') && document.activeElement === title && tokens.join(',') === '他欠你 0,你欠他 0,你把柄 2' && archive?.textContent.includes('借领状在你手里 他最怕它与粮商旧欠被放在同一页看') && archive.textContent.includes('你夜查旧册 他的借领状出了库房') && archive.textContent.includes('你正式问了他一回 说法已入情报台账') && claim?.textContent.includes('已取得说法 · P-003') && claim.textContent.includes('仍为「存疑」'), focused: document.activeElement === title, tokens }
    }
    if (id === 'profileRepute') {
      const anchor = Array.from(document.querySelectorAll('.profile-anchors button')).find(item => item.textContent.includes('望'))
      const section = last('#profile-sec-repute')
      const rect = section?.getBoundingClientRect()
      const impressions = Array.from(section?.querySelectorAll('.profile-impression') ?? [])
      const text = section?.textContent ?? ''
      return { ok: anchor?.getAttribute('aria-current') === 'true' && anchor?.classList.contains('active') && Boolean(section) && rect?.top >= -1 && rect?.top < window.innerHeight && impressions.length === 4 && ['名望', '信任', '畏惧', '合法性'].every(name => text.includes(name)) && ['刻', '能', '堤上传名', '会勘可托', '旧欠可谈', '责任共担', '不敢再辩', '表面顺从', '主簿警觉'].every(tag => text.includes(tag)) && section.querySelector('.profile-grade')?.textContent.includes('合龙'), impressions: impressions.length, top: rect?.top }
    }
    if (id === 'ledgerMaterialArrived') {
      const tabs = last('.ledger-folio-tabs')
      const segment = Array.from(document.querySelectorAll('.material-segment')).find(item => item.textContent.includes('已到场'))
      const paper = last('.material-focus-paper.focus-arrived')
      return { ok: tabs?.getAttribute('data-active') === 'material' && segment?.getAttribute('aria-pressed') === 'true' && segment.textContent.includes('40') && paper?.textContent.includes('已到场 · 40 垛') && paper.textContent.includes('在途已经靠岸 到场与复秤记录按原世界事件保留') && paper.textContent.includes('F-005 / 料场与复秤记录'), selected: segment?.getAttribute('aria-pressed'), text: paper?.textContent }
    }
    if (id === 'lifeAccountPrivate') {
      const button = Array.from(document.querySelectorAll('.life-account-button')).find(item => item.textContent.includes('私囊'))
      const inspector = last('.life-account-inspector')
      return { ok: button?.getAttribute('aria-pressed') === 'true' && inspector?.querySelector('header > span')?.textContent.includes('私囊 · 账页查验') && inspector.textContent.includes('当前私囊 54 两 已有 2 笔夜事件礼簿记录 数值只读原状态') && inspector.textContent.includes('原私囊状态 / 夜事件记录'), selected: button?.getAttribute('aria-pressed'), text: inspector?.textContent }
    }
    if (id === 'lifeHomeKitchen') {
      const tab = last('#life-tab-home')
      const kitchen = Array.from(document.querySelectorAll('.space-index-row')).find(item => item.textContent.includes('厨房'))
      const inspector = last('.space-inspector')
      return { ok: tab?.getAttribute('aria-selected') === 'true' && kitchen?.getAttribute('aria-pressed') === 'true' && inspector?.textContent.includes('家用入私囊 大额另记') && inspector.textContent.includes('月度家用与疾病 婚嫁 丧葬各有账位 当前只保留纸面结构 不预设金额 不执行月结') && inspector.textContent.includes('私囊 · 身体'), selected: kitchen?.getAttribute('aria-pressed'), text: inspector?.textContent }
    }
    if (id === 'lifeStreetFirm') {
      const tab = last('#life-tab-street')
      const firm = last('.space-index-row[data-street-id="firm"]')
      const inspector = last('.space-inspector[data-station-id="firm"]')
      return { ok: tab?.getAttribute('aria-selected') === 'true' && firm?.getAttribute('aria-pressed') === 'true' && inspector?.textContent.includes('未接触') && inspector.textContent.includes('尚无可查验的话') && inspector.textContent.includes('尚无已接触记录 此处只保留地点索引') && inspector.textContent.includes('不在地点卡中预写商号秘密或经营数值') && inspector.textContent.includes('私囊 · 人情'), selected: firm?.getAttribute('aria-pressed'), text: inspector?.textContent }
    }
    if (id === 'documentOriginal') {
      const sheet = last('.document-sheet')
      const panel = sheet?.querySelector('#document-panel')
      const remember = sheet?.querySelector('.remember-button')
      return { ok: last('#document-tab-original')?.getAttribute('aria-selected') === 'true' && panel?.getAttribute('data-doc-mode') === 'original' && panel.getAttribute('data-review-group') === 'cause' && panel.getAttribute('data-seam-lit') === 'false' && panel.querySelector('.vertical-title')?.textContent.includes('为呈报东堤渗险情事') && panel.querySelector('.original-source-pin')?.textContent.includes('初稿 · 只作查验焦点') && sheet.querySelector('.doc-status')?.textContent.includes('两版有改') && remember?.disabled === true && remember.textContent.includes('已记入情报台账'), mode: panel?.getAttribute('data-doc-mode'), remembered: remember?.textContent }
    }
    if (id === 'dossierEvidenceEmpty') {
      const folio = last('.dossier-folio')
      const selected = Array.from(folio?.querySelectorAll('[data-entry-id="evidence"][aria-pressed="true"]') ?? [])
      const empty = folio?.querySelector('.dossier-empty')
      const action = Array.from(folio?.querySelectorAll('.dossier-inspector-actions button') ?? []).find(item => item.textContent.includes('回证据并置'))
      return { ok: folio?.getAttribute('data-dossier-entry') === 'evidence' && selected.length === 2 && empty?.textContent.includes('附纸仍为空') && empty.textContent.includes('先到呈文对勘或账房选两处，正式记疑后才会归卷') && action?.disabled === true, selected: selected.length, empty: empty?.textContent }
    }
    if (id === 'evidenceE002Expanded') {
      const board = last('.evidence-board')
      const card = board?.querySelector('[data-chain-id="E-002"] .chain-card')
      const inspector = board?.querySelector('#chain-inspector')
      const action = inspector?.querySelector('.text-link')
      return { ok: card?.getAttribute('aria-expanded') === 'true' && card?.classList.contains('is-open') && inspector?.textContent.includes('原证查验 / E-002') && inspector.textContent.includes('主簿借领状') && inspector.textContent.includes('主簿借领三百两，垫付上年夫役工食') && inspector.textContent.includes('夜书房细查旧册可得 · 300 两') && action?.textContent.includes('带回账房并置'), expanded: card?.getAttribute('aria-expanded'), inspector: inspector?.textContent }
    }
    if (id === 'powerEchoGift') {
      const folio = last('.pw-folio')
      const tab = folio?.querySelector('#pw-echo-tab-gift')
      const echo = folio?.querySelector('.pw-echo')
      const audiences = Array.from(echo?.querySelectorAll('.pw-audience') ?? [])
      const byName = name => audiences.find(item => item.getAttribute('aria-label') === `${name}受众`)
      return { ok: tab?.getAttribute('aria-selected') === 'true' && echo?.querySelector('.pw-block-head h3')?.textContent.includes('同一场宴，四种人各自记住什么') && echo.querySelector('.pw-echo-event')?.textContent.includes('桑宅接风宴 · 未赴，闭门查旧册') && audiences.length === 4 && byName('上司')?.textContent.includes('未详') && byName('同僚')?.textContent.includes('主簿连夜打听谁动过旧册') && byName('士绅')?.textContent.includes('桑宅面上无光') && byName('士绅').textContent.includes('把话传进茶楼') && byName('百姓')?.textContent.includes('未详'), audiences: audiences.map(item => item.textContent) }
    }
    if (id === 'powerCommissionContext') {
      const folio = last('.pw-folio')
      const tab = folio?.querySelector('#pw-seat-commission')
      const rows = Array.from(folio?.querySelectorAll('.pw-row') ?? [])
      const material = rows.find(row => row.textContent.includes('拨料八至十垛'))
      const labor = rows.find(row => row.textContent.includes('雇募夫役'))
      const survey = rows.find(row => row.textContent.includes('会勘共担'))
      return { ok: folio?.getAttribute('data-seat') === 'commission' && tab?.getAttribute('aria-selected') === 'true' && folio.textContent.includes('签押人 · 河工委牌') && material?.textContent.includes('到场 40 垛内实拨，不动未发 10 垛') && labor?.textContent.includes('30 人已入委牌，夫食二十五两') && survey?.textContent.includes('县丞会勘在委牌上留名，责任共担'), seat: folio?.getAttribute('data-seat') }
    }
    if (id === 'profilePower') {
      const anchor = Array.from(document.querySelectorAll('.profile-anchors button')).find(item => item.textContent.includes('权'))
      const section = last('#profile-sec-power')
      const rect = section?.getBoundingClientRect()
      const tiers = Array.from(section?.querySelectorAll('.profile-tier-slip') ?? [])
      return { ok: anchor?.getAttribute('aria-current') === 'true' && anchor?.classList.contains('active') && Boolean(section) && rect?.top >= -1 && rect?.top < window.innerHeight && section.textContent.includes('能 / 可 / 该，分开看') && tiers.length === 3 && tiers.every(tier => tier.querySelector('.profile-tier-count b')?.textContent === '2' && tier.querySelector('.profile-tier-states')?.textContent.includes('已备 2')), tiers: tiers.length, top: rect?.top }
    }
    if (id === 'archiveSecrets') {
      const archive = last('.person-archive[data-person-id="zhubu"]')
      const title = archive?.querySelector('.archive-title')
      const claim = archive?.querySelector('.obtained-claim')
      return { ok: title?.textContent.includes('信息与秘密') && document.activeElement === title && claim?.textContent.includes('口供 · P-003 · 存疑') && claim.textContent.includes('河工银四千五百两俱已领出，三百两差额是运输损耗，账实无误') && archive?.textContent.includes('借领状在你手里 他最怕它与粮商旧欠被放在同一页看') && archive.textContent.includes('尚未知晓的秘密不显示内容，也不以清单提示存在多少未知'), focused: document.activeElement === title }
    }
    if (id === 'epilogueDeedPlanExpanded') {
      const button = Array.from(document.querySelectorAll('.deeds-timeline button[aria-controls]')).find(item => item.getAttribute('aria-controls') === 'deed-plan')
      const detail = last('#deed-plan')
      const locate = detail?.querySelector('.career-locate')
      return { ok: last('#career-tab-deeds')?.getAttribute('aria-selected') === 'true' && button?.getAttribute('aria-expanded') === 'true' && detail?.textContent.includes('据 · 东堤抢护签押底稿') && detail.textContent.includes('县丞会勘 · 工头监作 保正具结 夫食二十五两 发起与完成分别记录') && locate?.textContent.includes('回事务盘'), expanded: button?.getAttribute('aria-expanded') }
    }
    if (id === 'ledgerMaterialTransit') {
      const tabs = last('.ledger-folio-tabs')
      const segment = Array.from(document.querySelectorAll('.material-segment')).find(item => item.textContent.includes('在途'))
      const paper = last('.material-focus-paper.focus-transit')
      return { ok: tabs?.getAttribute('data-active') === 'material' && segment?.getAttribute('aria-pressed') === 'true' && segment.textContent.includes('0') && paper?.textContent.includes('在途 · 0 垛') && paper.textContent.includes('在途已归零 船已靠岸 不在到场之外重复计算') && paper.textContent.includes('原世界事件 / 在途十垛到岸') && last('.material-note')?.textContent.includes('在途已到岸。复秤才知虚实，未发十垛仍系于旧欠'), selected: segment?.getAttribute('aria-pressed'), text: paper?.textContent }
    }
    if (id === 'evidenceE003Expanded') {
      const board = last('.evidence-board')
      const card = board?.querySelector('[data-chain-id="E-003"] .chain-card')
      const inspector = board?.querySelector('#chain-inspector')
      const action = inspector?.querySelector('.text-link')
      return { ok: board?.getAttribute('data-source-focus') === 'E-003' && card?.getAttribute('aria-expanded') === 'true' && inspector?.textContent.includes('原证查验 / E-003') && inspector.textContent.includes('粮商旧欠票据') && inspector.textContent.includes('上年料二十垛，每垛十五两，尾欠三百两未付') && inspector.textContent.includes('不可重复记成六百两') && inspector.textContent.includes('问粮商或赴接风宴可得 · 300 两') && action?.textContent.includes('带回账房并置') && board.querySelectorAll('.chain-questions article').length === 5, expanded: card?.getAttribute('aria-expanded'), questions: board.querySelectorAll('.chain-questions article').length }
    }
    if (id === 'ruleEchoUnknownSelected') {
      const folio = last('.rb-folio')
      const volume = folio?.querySelector('#rb-volume-echo')
      const clause = folio?.querySelector('#rb-clause-echo-unknown')
      const lines = Array.from(folio?.querySelectorAll('.rb-correspondence .rb-projection-line') ?? [])
      return { ok: folio?.getAttribute('data-volume') === 'echo' && volume?.getAttribute('aria-selected') === 'true' && clause?.getAttribute('aria-pressed') === 'true' && folio.querySelector('.rb-correspondence h3')?.textContent.includes('未详就不推断') && lines.length === 3 && lines[0]?.textContent.includes('百姓') && lines[0].textContent.includes('验收 合龙 已有可依据的症状') && lines[1]?.textContent.includes('士绅') && lines[1].textContent.includes('礼簿已有取舍，回话可依') && lines[2]?.textContent.includes('上司') && lines[2].textContent.includes('勘报已入卷，不再只听县呈'), lines: lines.map(item => item.textContent) }
    }
    if (id === 'powerRiverContext') {
      const folio = last('.pw-folio')
      const tab = folio?.querySelector('#pw-seat-river')
      const rows = Array.from(folio?.querySelectorAll('.pw-row') ?? [])
      const probe = rows.find(row => row.textContent.includes('亲勘与探挖'))
      const material = rows.find(row => row.textContent.includes('料场复秤'))
      const commissioner = rows.find(row => row.textContent.includes('委员覆勘'))
      const patrol = rows.find(row => row.textContent.includes('洪峰前巡守'))
      return { ok: folio?.getAttribute('data-seat') === 'river' && tab?.getAttribute('aria-selected') === 'true' && folio.textContent.includes('河工主持人 · 本县正印官') && probe?.getAttribute('data-state') === 'ready' && probe.textContent.includes('闸底淘空三尺已在勘报') && material?.getAttribute('data-state') === 'ready' && material.textContent.includes('在途已归零') && commissioner?.getAttribute('data-state') === 'ready' && commissioner.textContent.includes('勘报 E-008 已入卷') && patrol?.getAttribute('data-state') === 'risk' && patrol.textContent.includes('暴雨已至，巡守与抢护同责') && folio.querySelectorAll('.pw-prohibition').length === 2, seat: folio?.getAttribute('data-seat'), patrol: patrol?.getAttribute('data-state') }
    }
    if (id === 'powerReviewContext') {
      const folio = last('.pw-folio')
      const tab = folio?.querySelector('#pw-seat-review')
      const rows = Array.from(folio?.querySelectorAll('.pw-row') ?? [])
      const files = rows.find(row => row.textContent.includes('覆勘与调卷'))
      const citation = rows.find(row => row.textContent.includes('考语入册'))
      const impeach = rows.find(row => row.textContent.includes('揭参与压案'))
      return { ok: folio?.getAttribute('data-seat') === 'review' && tab?.getAttribute('aria-selected') === 'true' && folio.textContent.includes('知府 · 府衙（审查座位）') && files?.getAttribute('data-state') === 'ready' && files.textContent.includes('已行 2 项，勘报与旧册在卷') && citation?.getAttribute('data-state') === 'ready' && citation.textContent.includes('考语已拟，措辞日后会被人翻出') && impeach?.getAttribute('data-state') === 'risk' && impeach.textContent.includes('两项俱留痕：清名与把柄各自入卷') && folio.querySelectorAll('.pw-prohibition').length === 3, seat: folio?.getAttribute('data-seat'), impeach: impeach?.getAttribute('data-state') }
    }
    if (id === 'archiveRelationsNavigate') {
      const archive = last('.person-archive[data-person-id="xiancheng"]')
      const title = archive?.querySelector('.archive-title')
      return { ok: archive?.classList.contains('depth-共事') && title?.textContent.includes('林绍棠 · 全貌') && document.activeElement === title && archive.querySelector('.archive-crumb')?.textContent.includes('全貌档案') && archive.querySelector('.archive-crumb')?.textContent.includes('林绍棠') && archive.querySelector('.archive-crumb')?.textContent.includes('综合主页') && archive.textContent.includes('他欠你 0 · 你欠他 1 · 把柄 0') && archive.querySelectorAll('.archive-questions article').length === 3, focused: document.activeElement === title }
    }
    if (id === 'epilogueDeedPeopleExpanded') {
      const button = Array.from(document.querySelectorAll('.deeds-timeline button[aria-controls]')).find(item => item.getAttribute('aria-controls') === 'deed-people')
      const detail = last('#deed-people')
      const locate = detail?.querySelector('.career-locate')
      return { ok: last('#career-tab-deeds')?.getAttribute('aria-selected') === 'true' && button?.getAttribute('aria-expanded') === 'true' && document.querySelectorAll('.deeds-timeline article.is-open').length === 1 && button?.textContent.includes('问人留词') && button.textContent.includes('正式接触 6 人 各自说法分别入册') && detail?.textContent.includes('据 · 人情接触记录 / 情报台账') && detail.textContent.includes('接触不等于相信 每份说法仍保留来源 未把传闻直接写成结论') && locate?.textContent.includes('回情报台账'), expanded: button?.getAttribute('aria-expanded') }
    }
    if (id === 'dossierReviewEmpty') {
      const folio = last('.dossier-folio')
      const selected = Array.from(folio?.querySelectorAll('[data-entry-id="review"][aria-pressed="true"]') ?? [])
      const empty = folio?.querySelector('.dossier-empty')
      const action = Array.from(folio?.querySelectorAll('.dossier-inspector-actions button') ?? []).find(item => item.textContent.includes('回上宪来文'))
      return { ok: last('#document-tab-dossier')?.getAttribute('aria-selected') === 'true' && folio?.getAttribute('data-dossier-entry') === 'review' && selected.length === 2 && empty?.textContent.includes('尚无县署回文') && empty.textContent.includes('府札仍在卷，可回原上宪工作面查验六法') && action?.disabled === false && folio.querySelector('.dossier-cover-register b')?.textContent.includes('1 / 4'), selected: selected.length, empty: empty?.textContent }
    }
    if (id === 'settlementMarketUnlocked') {
      const scene = last('.settlement-scene')
      const anchor = scene?.querySelector('[data-settlement-anchor="market"]')
      const action = Array.from(scene?.querySelectorAll('button') ?? []).find(item => item.textContent.includes('回证据并置'))
      return { ok: scene?.getAttribute('data-location') === 'town' && anchor?.getAttribute('aria-pressed') === 'true' && scene.textContent.includes('地点查验 / 裕丰粮行') && scene.textContent.includes('粮商旧欠票据已经取得，可与库账和借领状并置；同一笔三百不重复记成六百') && scene.textContent.includes('E-003 · 旧欠票据在卷') && action?.textContent.includes('回证据并置'), selected: anchor?.getAttribute('aria-pressed') }
    }
    if (id === 'affairsTokenCompareReordered') {
      const slots = Array.from(document.querySelectorAll('.policy-compare-slots article'))
      const first = slots[0]
      const second = slots[1]
      return { ok: slots.length === 2 && first?.querySelector('.policy-compare-order')?.textContent === '01' && first.textContent.includes('清丈') && second?.querySelector('.policy-compare-order')?.textContent === '02' && second.textContent.includes('以工代赈') && first.querySelector('[aria-label="前移清丈"]')?.disabled === true && first.querySelector('[aria-label="后移清丈"]')?.disabled === false && second.querySelector('[aria-label="前移以工代赈"]')?.disabled === false && second.querySelector('[aria-label="后移以工代赈"]')?.disabled === true, order: slots.map(slot => slot.textContent) }
    }
    if (id === 'cityGateBoundary') {
      const atlas = last('.city-atlas')
      const gate = atlas?.querySelector('[data-city-location="gate"]')
      const actions = atlas?.querySelector('.city-actions')
      return { ok: atlas?.getAttribute('data-city-location-active') === 'gate' && atlas.getAttribute('data-street-active') === '' && gate?.getAttribute('aria-pressed') === 'true' && actions?.textContent.includes('只保留城郭边界；出城、路程与抵达不在此启用') && actions.querySelectorAll('button').length === 0, selected: gate?.getAttribute('aria-pressed'), actions: actions?.textContent }
    }
    if (id === 'documentCompareReady') {
      const panel = last('#document-panel')
      const selected = Array.from(panel?.querySelectorAll('.compare-row button[aria-pressed="true"]') ?? [])
      const remember = last('.remember-button')
      return { ok: panel?.getAttribute('data-doc-mode') === 'compare' && panel.getAttribute('data-review-group') === 'cause' && panel.querySelector('.compare-intro span')?.textContent.includes('已选 2 / 3 处') && selected.length === 2 && selected[0]?.textContent.includes('堤土未实所致') && selected[1]?.textContent.includes('闸底情形未明，须探挖勘明') && remember?.disabled === false && remember.textContent.includes('记住疑点'), selected: selected.map(item => item.textContent), count: panel?.querySelector('.compare-intro span')?.textContent }
    }
    if (id === 'ledgerBorrowDebtCompared') {
      const selected = Array.from(document.querySelectorAll('.account-row[aria-pressed="true"]'))
      const preview = last('.ledger-selection-preview')
      const button = last('.ledger-compare-button')
      return { ok: selected.length === 2 && selected.some(item => item.textContent.includes('E-002')) && selected.some(item => item.textContent.includes('E-003')) && preview?.querySelector('header > span')?.textContent.includes('2 / 3') && preview.querySelector('.ledger-preview-note')?.textContent.includes('借领与旧欠数额相同 先核是否同一笔 不相加成六百两') && button?.disabled === false && button.textContent.includes('并置所选项，记下疑点'), selected: selected.map(item => item.textContent), note: preview?.querySelector('.ledger-preview-note')?.textContent }
    }
    if (id === 'intelligenceFreshEmpty') {
      const drawer = last('.intelligence-drawer')
      const selected = drawer?.querySelector('.knowledge-legend button[aria-pressed="true"]')
      const empties = Array.from(drawer?.querySelectorAll('.intelligence-records .empty-paper') ?? [])
      return { ok: selected?.textContent.includes('存疑0') && empties.length === 2 && empties[0]?.textContent.includes('尚无疑点 去呈文对勘选两处文字 或把两本账并置') && empties[1]?.textContent.includes('还没有正式问话 人物公开身份可见 真实说法须亲自接触') && !drawer.querySelector('.clue-card') && !drawer.querySelector('.claim-card'), filter: selected?.textContent, empties: empties.map(item => item.textContent) }
    }
    if (id === 'briefFreshEmpty') {
      const empty = last('.brief-empty')
      const tabs = Array.from(document.querySelectorAll('.brief-tabs [role="tab"]'))
      return { ok: empty?.textContent.includes('尚无文书可拟') && empty.textContent.includes('先签押委牌，或候府札到县；揭须先自行揭参') && tabs.length === 3 && tabs.every(tab => tab.disabled === true && tab.getAttribute('aria-disabled') === 'true') && !document.querySelector('.brief-sheet'), tabs: tabs.map(tab => tab.disabled) }
    }
    if (id === 'dossierOutcomeEmpty') {
      const folio = last('.dossier-folio')
      const selected = Array.from(folio?.querySelectorAll('[data-entry-id="outcome"][aria-pressed="true"]') ?? [])
      const empty = folio?.querySelector('.dossier-empty')
      const action = Array.from(folio?.querySelectorAll('.dossier-inspector-actions button') ?? []).find(item => item.textContent.includes('回考语行状'))
      return { ok: folio?.getAttribute('data-dossier-entry') === 'outcome' && selected.length === 2 && empty?.textContent.includes('题销未届') && empty.textContent.includes('到第十日验收后，仍回原 S-10 考语与行状') && action?.disabled === true && folio.querySelector('.dossier-cover-register b')?.textContent.includes('1 / 4'), selected: selected.length, empty: empty?.textContent }
    }
    if (id === 'personNameCardBackExpanded') {
      const card = last('.name-card[data-face="back"]')
      const flip = card?.querySelector('.name-card-flip')
      const more = card?.querySelector('.name-card-more')
      const items = Array.from(card?.querySelectorAll('.name-card-back ol li') ?? [])
      return { ok: card?.getAttribute('data-rank-frame-status') === 'loaded' && flip?.getAttribute('aria-pressed') === 'true' && flip.textContent.includes('看名帖正面') && more?.getAttribute('aria-expanded') === 'true' && more.textContent.includes('收起接触记录') && items.length === 3 && items[0]?.textContent.includes('第一日 你托他主办东堤抢护 料8垛 夫30人') && items[1]?.textContent.includes('你随他下坑探挖 闸底淘空三尺亲见') && items[2]?.textContent.includes('你正式问了他一回 说法已入情报台账'), frame: card?.getAttribute('data-rank-frame-status'), items: items.map(item => item.textContent) }
    }
    if (id === 'personUnknownVeiled') {
      const drawer = last('.side-drawer')
      const empty = drawer?.querySelector('.panel-veiled .empty-paper')
      const action = drawer?.querySelector('.drawer-footer .primary-button')
      return { ok: empty?.textContent.includes('只闻其名。能力、动机与三问须正式接触后才可见；人物卡不靠抽卡获得') && drawer.querySelector('.contact-route-empty')?.textContent.includes('尚未正式接触 · 只保留公开名录与闻名记录') && !drawer.querySelector('.person-folios') && action?.textContent.includes('正式问 河工幕友 · 1 时段'), empty: empty?.textContent }
    }
    if (id === 'settlementMarketLocked') {
      const scene = last('.settlement-scene')
      const anchor = scene?.querySelector('[data-settlement-anchor="market"]')
      const action = Array.from(scene?.querySelectorAll('button') ?? []).find(item => item.textContent.includes('问粮商旧欠'))
      return { ok: scene?.getAttribute('data-location') === 'town' && anchor?.getAttribute('aria-pressed') === 'true' && scene.textContent.includes('地点查验 / 裕丰粮行') && scene.textContent.includes('粮行与旧欠只保留已知名目。未取得 E-003 前，不显示票据全文') && scene.textContent.includes('阮裕丰 · 粮行经手人') && action?.textContent.includes('问粮商旧欠'), selected: anchor?.getAttribute('aria-pressed') }
    }
    if (id === 'epilogueDeedOutcomeExpanded') {
      const button = Array.from(document.querySelectorAll('.deeds-timeline button[aria-controls]')).find(item => item.getAttribute('aria-controls') === 'deed-outcome')
      const detail = last('#deed-outcome')
      const locate = detail?.querySelector('.career-locate')
      return { ok: last('#career-tab-deeds')?.getAttribute('aria-selected') === 'true' && button?.getAttribute('aria-expanded') === 'true' && document.querySelectorAll('.deeds-timeline article.is-open').length === 1 && detail?.textContent.includes('据 · 东堤抢护题销册') && detail.textContent.includes('赵九河工程4 · 夫役30人 → 3.2') && detail.textContent.includes('拨料8垛 · 会勘留痕 +0.5 → 1.5') && detail.textContent.includes('委员覆勘印证工法 阻力减半 → +0.5') && locate?.textContent.includes('回因果纸'), expanded: button?.getAttribute('aria-expanded') }
    }
    if (id === 'documentCompareRemembered') {
      const panel = last('#document-panel')
      const selected = Array.from(panel?.querySelectorAll('.compare-row button[aria-pressed="true"]') ?? [])
      const remember = last('.remember-button')
      return { ok: panel?.getAttribute('data-doc-mode') === 'compare' && selected.length === 2 && panel.querySelector('.compare-intro span')?.textContent.includes('已选 2 / 3 处') && remember?.classList.contains('is-done') && remember.disabled === true && remember.textContent.includes('已记入情报台账') && last('.nav-intel em')?.textContent === '1', selected: selected.length, remember: remember?.textContent, intelCount: last('.nav-intel em')?.textContent }
    }
    if (id === 'ledgerHearsayCompared') {
      const selected = Array.from(document.querySelectorAll('.account-row[aria-pressed="true"]'))
      const preview = last('.ledger-selection-preview')
      const button = last('.ledger-compare-button')
      return { ok: last('.ledger-folio-tabs')?.getAttribute('data-active') === 'compare' && selected.length === 2 && selected[0]?.textContent.includes('E-001') && selected[1]?.textContent.includes('P-006') && preview?.querySelector('header > span')?.textContent.includes('2 / 3') && preview.querySelector('.ledger-preview-note p')?.textContent.includes('票据与传闻已经分开 无凭据的说法不能顶替账面事实') && button?.disabled === false && button.textContent.includes('并置所选项，记下疑点'), selected: selected.map(item => item.textContent), note: preview?.querySelector('.ledger-preview-note p')?.textContent }
    }
    if (id === 'officialFreshCitationArchived') {
      const paper = last('.review-paper')
      const card = paper?.querySelector('.action-card')
      const run = paper?.querySelector('.action-run')
      return { ok: paper?.getAttribute('data-reply-state') === 'archived' && card?.getAttribute('data-archive-state') === '朱印入卷' && paper.querySelector('.citation-line')?.textContent.includes('考语 · 到任伊始 河工未固') && paper.querySelector('.review-actions-head > span')?.textContent.includes('已入卷 1 / 6') && run?.disabled === true && run.textContent.includes('已入卷') && Boolean(paper.querySelector('.action-archive-seal')), citation: paper?.querySelector('.citation-line')?.textContent }
    }
    if (id === 'evidenceFreshLocked') {
      const board = last('.evidence-board')
      const first = board?.querySelector('[data-chain-id="E-001"] .chain-card')
      const second = board?.querySelector('[data-chain-id="E-002"] .chain-card')
      const third = board?.querySelector('[data-chain-id="E-003"] .chain-card')
      const sourceFocus = board?.getAttribute('data-source-focus')
      const focusOk = sourceFocus === 'none' || sourceFocus === 'E-001'
      return { ok: Boolean(board && focusOk && first && !first.disabled && first.getAttribute('aria-expanded') === 'false' && second?.disabled === true && third?.disabled === true && board.querySelector('.chain-note')?.textContent.includes('已解锁 1 / 3 件') && board.querySelector('.chain-questions .chain-empty')?.textContent.includes('先把库房账册与借领状并置 问题才会长出来') && Boolean(board.querySelector('.comparison-list .chain-empty')) && !board.querySelector('#chain-inspector')), sourceFocus, active: document.activeElement?.textContent?.slice(0, 40), unlocked: board?.querySelector('.chain-note')?.textContent }
    }
    if (id === 'evidenceFreshEmpty') {
      const board = last('.evidence-board')
      const documentLink = board?.querySelector('.source-correspondence-grid button')
      const empties = Array.from(board?.querySelectorAll('.chain-empty') ?? [])
      return { ok: Boolean(board && documentLink?.disabled === true && empties.length === 2 && empties[0]?.textContent.includes('先把库房账册与借领状并置 问题才会长出来') && empties[1]?.textContent.includes('到呈文「对勘」或账房选两处 疑点会在这里留下可追问的形式') && !board.querySelector('.chain-questions article') && !board.querySelector('.comparison-card')), empties: empties.map(item => item.textContent) }
    }
    if (id === 'evidenceQuestionsReady') {
      const board = last('.evidence-board')
      const questions = Array.from(board?.querySelectorAll('.chain-questions article') ?? [])
      return { ok: Boolean(board && questions.length === 5 && board.querySelector('.chain-note')?.textContent.includes('已解锁 3 / 3 件') && !board.querySelector('.chain-questions .chain-empty') && questions[1]?.textContent.includes('借领三百与旧欠三百数额相同') && questions[2]?.textContent.includes('谁有权划这一笔') && questions[3]?.textContent.includes('修造册上旧闸料数与今次拨料逐垛对核') && questions[4]?.textContent.includes('修造册与委员勘报相合')), questions: questions.map(item => item.textContent) }
    }
    if (id === 'evidenceExternalShelfReady') {
      const board = last('.evidence-board')
      const cards = Array.from(board?.querySelectorAll('[data-external-evidence]') ?? [])
      const inspector = board?.querySelector('#chain-inspector')
      const ledgerReturn = board?.querySelector('.source-correspondence-grid button:last-child')
      const activeCard = board?.querySelector('[data-external-evidence="E-004"]')
      return { ok: Boolean(board && cards.length === 2 && cards[0]?.getAttribute('data-external-evidence') === 'E-004' && cards[1]?.getAttribute('data-external-evidence') === 'E-008' && !board.querySelector('[data-external-evidence="E-007"]') && activeCard?.getAttribute('aria-pressed') === 'true' && inspector?.getAttribute('data-evidence-ref') === 'E-004' && inspector.querySelector('h3')?.textContent.includes('河厅旧修造册') && inspector.querySelector('p')?.textContent.includes('旧工料数在册') && ledgerReturn?.disabled === true && ledgerReturn.textContent.includes('E-004 非账房账证') && document.activeElement === activeCard), cards: cards.map(item => item.getAttribute('data-external-evidence')), focused: document.activeElement?.getAttribute('data-external-evidence') }
    }
    if (id === 'evidenceQuestionExternalReturned') {
      const board = last('.evidence-board')
      const inspector = board?.querySelector('#chain-inspector')
      const activeCard = board?.querySelector('[data-external-evidence="E-004"]')
      const secondCard = board?.querySelector('[data-external-evidence="E-008"]')
      const ledgerReturn = board?.querySelector('.source-correspondence-grid button:last-child')
      const inspectorRect = inspector?.getBoundingClientRect()
      const scrollRect = board?.querySelector('.evidence-scroll')?.getBoundingClientRect()
      const inspectorVisible = Boolean(inspectorRect && scrollRect && inspectorRect.top >= scrollRect.top - 1 && inspectorRect.top < scrollRect.bottom)
      return { ok: Boolean(board && board.getAttribute('data-source-focus') === 'E-004' && inspector?.getAttribute('data-evidence-ref') === 'E-004' && inspector.querySelector('h3')?.textContent.includes('河厅旧修造册') && activeCard?.getAttribute('aria-pressed') === 'true' && secondCard?.getAttribute('aria-pressed') === 'false' && ledgerReturn?.disabled === true && ledgerReturn.textContent.includes('E-004 非账房账证') && document.activeElement?.getAttribute('aria-label') === '收起原证查验' && board?.querySelectorAll('.chain-questions article')[4]?.textContent.includes('修造册与委员勘报相合') && inspectorVisible), focused: document.activeElement?.getAttribute('aria-label'), active: activeCard?.getAttribute('aria-pressed'), second: secondCard?.getAttribute('aria-pressed'), inspectorVisible }
    }
    if (id === 'evidenceQuestionLedgerReturned') {
      const selected = Array.from(document.querySelectorAll('.account-row[aria-pressed="true"]'))
      const preview = last('.ledger-selection-preview')
      const returnChip = last('.return-chip')
      return { ok: selected.length === 2 && selected[0]?.textContent.includes('E-002') && selected[1]?.textContent.includes('E-003') && preview?.querySelector('header > span')?.textContent.includes('2 / 3') && preview.querySelector('.ledger-preview-note')?.textContent.includes('借领与旧欠数额相同 先核是否同一笔 不相加成六百两') && returnChip?.getAttribute('aria-label') === '回到证据板 · 回查 · 账房 · E-002、E-003', selected: selected.map(item => item.textContent), returnLabel: returnChip?.getAttribute('aria-label') }
    }
    if (id === 'ledgerGapJumpComparison') {
      const selected = Array.from(document.querySelectorAll('.account-row[aria-pressed="true"]'))
      const preview = last('.ledger-selection-preview')
      return { ok: last('.ledger-folio-tabs')?.getAttribute('data-active') === 'compare' && selected.length === 2 && selected[0]?.textContent.includes('E-001') && selected[1]?.textContent.includes('E-002') && preview?.querySelector('header > span')?.textContent.includes('2 / 3') && preview.querySelector('.ledger-preview-note')?.textContent.includes('同是三百两 一记运输损耗 一记垫付工食 名目仍待核'), selected: selected.map(item => item.textContent) }
    }
    if (id === 'ledgerSelectionDeselected') {
      const selected = document.querySelectorAll('.account-row[aria-pressed="true"]')
      const preview = last('.ledger-selection-preview')
      const button = last('.ledger-compare-button')
      const empty = preview?.querySelector('.selection-placeholder')
      return { ok: last('.ledger-folio-tabs')?.getAttribute('data-active') === 'compare' && selected.length === 0 && preview?.querySelector('header > span')?.textContent.includes('0 / 3') && preview.querySelectorAll('.ledger-preview-list article').length === 0 && empty?.textContent.includes('先点两本账 此处会按点选顺序展开并置') && button?.disabled === true && button.textContent.includes('再选一项，开始对勘') && !preview.querySelector('.ledger-preview-note'), count: preview?.querySelector('header > span')?.textContent }
    }
    if (id === 'epilogueSeamGhost') {
      const seal = last('.career-seam-trigger')
      const toggle = last('.career-ghost-toggle')
      const slip = last('#career-seam-slip')
      const pages = last('.career-pages')
      const ghostStyle = pages ? getComputedStyle(pages, '::before') : null
      return { ok: seal?.getAttribute('aria-expanded') === 'true' && seal.getAttribute('aria-controls') === 'career-seam-slip' && toggle?.getAttribute('aria-pressed') === 'true' && toggle.textContent.includes('透印 · 开') && pages?.getAttribute('data-seam-ghost') === 'true' && ghostStyle?.display !== 'none' && Number(ghostStyle?.opacity) > 0 && ghostStyle?.backgroundImage !== 'none' && slip?.textContent.includes('半印只作装帧，不作印信、不表判定'), ghost: pages?.getAttribute('data-seam-ghost'), ghostDisplay: ghostStyle?.display, ghostOpacity: ghostStyle?.opacity }
    }
    if (id === 'epilogueTabKeyboard') {
      const tab = last('#career-tab-deeds')
      const panel = last('#career-panel-deeds')
      const tabStops = Array.from(document.querySelectorAll('.career-tabs [role="tab"]')).filter(item => item.tabIndex === 0)
      return { ok: tab?.getAttribute('aria-selected') === 'true' && document.activeElement === tab && Boolean(panel) && panel.getAttribute('aria-labelledby') === 'career-tab-deeds' && tab.querySelector('.folio-tab-dot')?.classList.contains('is-read') && tabStops.length === 1 && tabStops[0] === tab, focused: document.activeElement?.id, tabStops: tabStops.length }
    }
    if (id === 'personAskCommitted') {
      const drawer = last('.side-drawer')
      const claim = drawer?.querySelector('.obtained-claim')
      const action = drawer?.querySelector('.drawer-footer .primary-button')
      return { ok: document.querySelector('.app-shell')?.getAttribute('data-period') === '午' && drawer?.querySelector('.contact-route')?.classList.contains('depth-相识') && drawer.querySelector('.contact-route')?.textContent.includes('你正式问了他一回 说法已入情报台账') && last('#person-tab-questions')?.getAttribute('aria-selected') === 'true' && claim?.textContent.includes('已取得说法 · P-002') && action?.textContent.includes('复述口供 · 0 费'), period: document.querySelector('.app-shell')?.getAttribute('data-period'), claim: claim?.textContent }
    }
    if (id === 'settlementSoilLocked') {
      const scene = last('.settlement-scene')
      const anchor = scene?.querySelector('[data-settlement-anchor="soil"]')
      const action = Array.from(scene?.querySelectorAll('button') ?? []).find(item => item.textContent.includes('回抢护委牌'))
      return { ok: scene?.getAttribute('data-location') === 'manor' && anchor?.getAttribute('aria-pressed') === 'true' && scene.textContent.includes('土源必须与抢护工法、坟地边界和会勘一起决定。当前尚未签押') && scene.textContent.includes('东堤抢护 · 委托预览') && scene.textContent.includes('不预写取土结果') && Boolean(action), selected: anchor?.getAttribute('aria-pressed') }
    }
    if (id === 'locationStationRegisterFresh') {
      const scene = last('.location-scene')
      const anchor = scene?.querySelector('[data-location-anchor="register"]')
      const action = Array.from(scene?.querySelectorAll('button') ?? []).find(item => item.textContent.includes('回上宪来文'))
      return { ok: scene?.getAttribute('data-location') === 'station' && anchor?.getAttribute('aria-pressed') === 'true' && scene.textContent.includes('府札与县署回文') && scene.textContent.includes('尚无县署回文') && Boolean(action), selected: anchor?.getAttribute('aria-pressed') }
    }
    if (id === 'epilogueDeedDocumentExpanded') {
      const button = Array.from(document.querySelectorAll('.deeds-timeline button[aria-controls]')).find(item => item.getAttribute('aria-controls') === 'deed-document')
      const detail = last('#deed-document')
      const locate = detail?.querySelector('.career-locate')
      return { ok: last('#career-tab-deeds')?.getAttribute('aria-selected') === 'true' && button?.getAttribute('aria-expanded') === 'true' && detail?.textContent.includes('据 · cause-initial / cause-final') && detail.textContent.includes('未经探挖，初稿凭什么先定“堤土未实”？谁让书办这样写？') && locate?.textContent.includes('回案卷'), expanded: button?.getAttribute('aria-expanded') }
    }
    if (id === 'archiveSecretsUnasked') {
      const archive = last('.person-archive[data-person-id="foreman"]')
      const title = archive?.querySelector('.archive-title')
      const empties = Array.from(archive?.querySelectorAll('.archive-empty') ?? [])
      return { ok: archive?.classList.contains('depth-共事') && title?.textContent.includes('信息与秘密') && document.activeElement === title && empties.some(item => item.textContent.includes('尚未正式问话 · 无已掌握说法')) && empties.some(item => item.textContent.includes('尚未发现把柄 · 知道不等于能用')) && !archive.querySelector('.obtained-claim') && archive.textContent.includes('尚未知晓的秘密不显示内容，也不以清单提示存在多少未知'), focused: document.activeElement === title }
    }
    if (id === 'evidenceArchiveOriginExpanded') {
      const board = last('.evidence-board')
      const card = board?.querySelector('[data-chain-id="E-002"] .chain-card')
      const slip = board?.querySelector('.evidence-return-slip')
      return { ok: board?.getAttribute('data-source-focus') === 'E-002' && board.querySelector('[data-evidence-origin-ref="E-002"]')?.textContent.includes('人物档案回查 · E-002 · 已取得') && card?.getAttribute('aria-expanded') === 'true' && Boolean(board.querySelector('#chain-inspector')) && slip?.getAttribute('aria-label') === '回原处 · 人物档案 · 王慎之 · 历史与公文 · E-002', expanded: card?.getAttribute('aria-expanded'), returnLabel: slip?.getAttribute('aria-label') }
    }
    if (id === 'evidenceArchiveExternalExpanded') {
      const board = last('.evidence-board')
      const inspector = board?.querySelector('#chain-inspector')
      const slip = board?.querySelector('.evidence-return-slip')
      const ledgerAction = Array.from(inspector?.querySelectorAll('button') ?? []).find(item => item.textContent.includes('带回账房并置'))
      const ledgerReturn = board?.querySelector('.source-correspondence-grid button:last-child')
      return { ok: board?.getAttribute('data-source-focus') === 'E-008' && board.querySelector('[data-evidence-origin-ref="E-008"]')?.textContent.includes('人物档案回查 · E-008 · 已取得') && inspector?.getAttribute('data-evidence-ref') === 'E-008' && inspector.querySelector('h3')?.textContent.includes('委员勘报') && inspector.querySelector('p')?.textContent.includes('勘报与探挖相合') && inspector.querySelector('footer span')?.textContent.includes('委员勘报 / 上宪批答') && !board.querySelector('[data-chain-id="E-008"]') && !ledgerAction && ledgerReturn?.disabled === true && ledgerReturn.textContent.includes('E-008 非账房账证') && slip?.getAttribute('aria-label') === '回原处 · 人物档案 · 顾逢源 · 历史与公文 · E-008' && document.activeElement?.getAttribute('aria-label') === '收起原证查验', focused: document.activeElement?.getAttribute('aria-label'), returnLabel: slip?.getAttribute('aria-label') }
    }
    if (id === 'evidenceArchiveProbeExpanded') {
      const board = last('.evidence-board')
      const inspector = board?.querySelector('#chain-inspector')
      const slip = board?.querySelector('.evidence-return-slip')
      const ledgerAction = Array.from(inspector?.querySelectorAll('button') ?? []).find(item => item.textContent.includes('带回账房并置'))
      const ledgerReturn = board?.querySelector('.source-correspondence-grid button:last-child')
      return { ok: board?.getAttribute('data-source-focus') === 'E-007' && board.querySelector('[data-evidence-origin-ref="E-007"]')?.textContent.includes('人物档案回查 · E-007 · 已取得') && inspector?.getAttribute('data-evidence-ref') === 'E-007' && inspector.querySelector('h3')?.textContent.includes('探挖记录') && inspector.querySelector('p')?.textContent.includes('旧闸底淘空三尺') && inspector.querySelector('footer span')?.textContent.includes('东堤亲勘 / 探挖记录') && !board.querySelector('[data-chain-id="E-007"]') && !ledgerAction && ledgerReturn?.disabled === true && ledgerReturn.textContent.includes('E-007 非账房账证') && slip?.getAttribute('aria-label') === '回原处 · 人物档案 · 赵九河 · 历史与公文 · E-007' && document.activeElement?.getAttribute('aria-label') === '收起原证查验', focused: document.activeElement?.getAttribute('aria-label'), returnLabel: slip?.getAttribute('aria-label') }
    }
    const intelFilters = {
      intelFilterDoubt: { label: '存疑', heading: '你亲手记下的疑点' },
      intelFilterVerified: { label: '已核实', heading: '公开事实' },
      intelFilterHearsay: { label: '听说', heading: '转述与传闻' },
      intelFilterSpeculation: { label: '推测', heading: '单独记下的推测' },
    }
    if (intelFilters[id]) {
      const { label, heading } = intelFilters[id]
      const selected = document.querySelector('.intelligence-drawer .knowledge-legend button[aria-pressed="true"]')
      const records = document.querySelectorAll('.intelligence-drawer .intelligence-records')
      const current = records[records.length - 1]
      const stateOk = id === 'intelFilterVerified'
        ? current?.querySelectorAll('.fact-row').length === 2
        : id === 'intelFilterHearsay'
          ? Boolean(current?.querySelector('.hearsay-card'))
          : id === 'intelFilterSpeculation'
            ? current?.querySelector('.empty-paper')?.textContent.includes('尚无单列为推测')
            : current?.textContent.includes(heading)
      return { ok: Boolean(selected?.textContent.includes(label) && current?.textContent.includes(heading) && stateOk), filter: label }
    }
    if (id === 'plan') {
      const button = document.querySelector('.plan-drawer .plan-summary .primary-button')
      const ticket = document.querySelector('.plan-drawer .plan-ticket-status')
      const why = document.querySelector('.plan-drawer .rb-why-not')
      return { ok: Boolean(button?.disabled && ticket?.textContent.includes('待补足') && why?.textContent.includes('尚缺保正具结')) }
    }
    if (id === 'planCoordinator') {
      const selected = document.querySelector('.plan-drawer .choice-list button[aria-pressed="true"]')
      const button = document.querySelector('.plan-drawer .plan-summary .primary-button')
      const ticket = document.querySelector('.plan-drawer .plan-ticket')
      const warning = document.querySelector('.plan-drawer .inline-warning')
      const why = document.querySelector('.plan-drawer .rb-why-not')
      return { ok: Boolean(selected?.textContent.includes('林绍棠') && button?.disabled && ticket?.textContent.includes('林绍棠') && warning?.textContent.includes('协办') && why?.textContent.includes('条件尚未补足')) }
    }
    if (id === 'planReady') {
      const guarantee = document.querySelector('.plan-drawer .guarantee-check')
      const button = document.querySelector('.plan-drawer .plan-summary .primary-button')
      const ticket = document.querySelector('.plan-drawer .plan-ticket')
      return { ok: Boolean(guarantee?.getAttribute('aria-pressed') === 'true' && button && !button.disabled && ticket?.textContent.includes('可签押') && ticket?.textContent.includes('保正具结已附') && !document.querySelector('.plan-drawer .rb-why-not')) }
    }
    if (id === 'planRisk') {
      const supervisor = document.querySelector('.plan-drawer .plan-fields select')
      const guarantee = document.querySelector('.plan-drawer .guarantee-check')
      const button = document.querySelector('.plan-drawer .plan-summary .primary-button')
      const risk = document.querySelector('.plan-drawer .plan-entitlement .pw-risk-strip')
      const ticket = document.querySelector('.plan-drawer .plan-ticket')
      return { ok: Boolean(supervisor?.value === '仅工头监作 · 暂无会勘' && guarantee?.getAttribute('aria-pressed') === 'true' && button && !button.disabled && risk?.textContent.includes('无会勘签押') && ticket?.textContent.includes('仅工头监作')) }
    }
    if (id === 'signing') {
      const dialog = document.querySelector('.signing-paper[role="dialog"]')
      return { ok: dialog?.getAttribute('aria-label') === '东堤抢护签押落印' && document.querySelector('.signing-caption')?.textContent.includes('印已落 事已发起') }
    }
    if (id === 'affairsStagePast') {
      const inspector = document.querySelector('.stage-inspector')
      const selected = document.querySelector('.stage-node[aria-pressed="true"]')
      return { ok: Boolean(inspector?.textContent.includes('已经走过') && inspector?.textContent.includes('接呈立案') && selected?.textContent.includes('接呈立案')) }
    }
    if (id === 'affairsStageFuture') {
      const inspector = document.querySelector('.stage-inspector')
      const selected = document.querySelector('.stage-node[aria-pressed="true"]')
      return { ok: Boolean(inspector?.textContent.includes('尚未到此') && inspector?.textContent.includes('验收题销') && selected?.textContent.includes('验收题销')) }
    }
    if (id === 'affairsCheckpoint') return { ok: document.querySelector('.task-checkpoint')?.getAttribute('aria-expanded') === 'true' && Boolean(document.querySelector('.task-checkpoint-detail')) }
    const clockStates = { affairsClockEmpty: { day: 1, state: null }, affairsClockHandled: { day: 2, state: '已处理' }, affairsClockPending: { day: 8, state: '待决' } }
    if (clockStates[id]) {
      const { day, state } = clockStates[id]
      const inspector = document.querySelector('.world-day-inspector')
      const event = document.querySelector('.world-day-event')
      const eventOk = state ? event?.getAttribute('data-event-state') === state : inspector?.textContent.includes('无公开日程节点')
      return { ok: Boolean(inspector?.textContent.includes(`第${day}日`) && eventOk), day, state }
    }
    if (id === 'affairsTokenBack') return { ok: Boolean(document.querySelector('#affairs-panel-tokens .policy-flip-card.is-back')) }
    if (id === 'affairsTokenCompare') {
      const slots = Array.from(document.querySelectorAll('.policy-compare-slots article'))
      const text = slots.map(slot => slot.textContent).join(' ')
      return { ok: slots.length === 2 && text.includes('以工代赈') && text.includes('清丈'), slots: slots.length }
    }
    const affairViews = { affairsTasks: 'tasks', affairsTokens: 'tokens' }
    if (affairViews[id]) {
      const view = affairViews[id]
      return { ok: Boolean(document.querySelector(`#affairs-tab-${view}[aria-selected="true"]`) && document.querySelector(`#affairs-panel-${view}`)), view }
    }
    const officeTabs = { affairsOfficePersonnel: '吏', affairsOfficeRevenue: '户', affairsOfficeRites: '礼', affairsOfficeWar: '兵', affairsOfficeJustice: '刑', affairsOffices: '工' }
    if (officeTabs[id]) return { ok: Boolean(document.querySelector(`#office-tab-${officeTabs[id]}[aria-selected="true"]`) && document.querySelector('#office-panel')), office: officeTabs[id] }
    const officialFresh = { officialFreshEndorse: 'endorse', officialFreshCommissioner: 'commissioner', officialFreshFiles: 'files', officialFreshCitation: 'citation', officialFreshImpeach: 'impeach' }
    if (officialFresh[id]) {
      const action = officialFresh[id]
      const selected = document.querySelector(`[data-action-id="${action}"]`)
      const card = document.querySelector('.action-card')
      const head = document.querySelector('.review-actions-head > span')
      return { ok: Boolean(document.querySelector('.review-paper')?.getAttribute('data-reply-state') === 'review' && selected?.getAttribute('aria-pressed') === 'true' && card?.getAttribute('data-archive-state') === '墨稿待落' && head?.textContent.includes('0 / 6') && !document.querySelector('.action-confirm')) }
    }
    if (id === 'officialImpeachConfirm') {
      const selected = document.querySelector('[data-action-id="impeach"]')
      const confirm = document.querySelector('.action-confirm')
      return { ok: Boolean(document.querySelector('.review-paper')?.getAttribute('data-reply-state') === 'review' && selected?.getAttribute('aria-pressed') === 'true' && confirm?.textContent.includes('揭参一出')) }
    }
    if (id === 'officialImpeachConfirmed' || id === 'officialEndorseConfirmed') {
      const action = id === 'officialImpeachConfirmed' ? 'impeach' : 'endorse'
      const selected = document.querySelector(`[data-action-id="${action}"]`)
      return { ok: Boolean(document.querySelector('.review-paper')?.getAttribute('data-reply-state') === 'archived' && selected?.classList.contains('is-done') && document.querySelector('.action-archive-seal')) }
    }
    if (id === 'officialAction') {
      const selected = document.querySelector('[data-action-id="suppress"]')
      return { ok: document.querySelector('.review-paper')?.getAttribute('data-reply-state') === 'review' && selected?.getAttribute('aria-pressed') === 'true' && !document.querySelector('.action-confirm') }
    }
    if (id === 'officialConfirm') return { ok: document.querySelector('.review-paper')?.getAttribute('data-reply-state') === 'review' && Boolean(document.querySelector('.action-confirm')) }
    if (id === 'officialConfirmed') {
      const selected = document.querySelector('[data-action-id="suppress"]')
      return { ok: document.querySelector('.review-paper')?.getAttribute('data-reply-state') === 'archived' && selected?.classList.contains('is-done') && Boolean(document.querySelector('.action-archive-seal')) }
    }
    return { ok: true }
  }, { id, expectedReturn: returnExpectations.get(id) })
  const ok = evidence.clientWidth === width && evidence.scrollWidth <= width + 1 && rootInViewport && evidence.clipped.length === 0 && evidence.overlapping.length === 0 && !invalidText && !nativeFileExposed && dynamicState.ok
  check(`200% ${width}px ${label}无横向溢出或文本裁切`, ok, JSON.stringify({ ...evidence, invalidText, nativeFileExposed, dynamicState }))
  await page.screenshot({ path: `${OUT}/${id}-${width}.png`, fullPage: true, animations: 'disabled', timeout: 30000 })
}

async function openOverlay(id) {
  if (id === 'intelligence') await page.locator('.nav-intel').click()
  if (id === 'evidence') {
    await page.locator('.nav-intel').click()
    await page.locator('.evidence-entry').click()
  }
  if (id === 'plan') {
    await page.locator('.main-nav button:has-text("今日")').click()
    await page.locator('.hotspot-seal').click()
  }
  if (id === 'person') {
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('.person-card').first().click()
  }
  if (id === 'archive') await page.locator('.archive-entry').click()
  if (id === 'debt') {
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('.people-debt-button').click()
  }
  if (id === 'power') await page.locator('.power-seal').click()
  if (id === 'rule') await page.locator('.rule-seal').click()
  if (id === 'save') {
    await page.locator('.goal-seal').click()
    await page.locator('.save-folio-head').click()
    await page.locator('.save-folio-library').scrollIntoViewIfNeeded()
  }
}

async function closeOverlay(id) {
  if (id === 'intelligence') await page.locator('.intelligence-drawer .drawer-header .icon-button').click()
  if (id === 'evidence') await page.locator('[aria-label="收起并置"]').click()
  if (id === 'plan') await page.locator('.plan-drawer .drawer-header .icon-button').click()
  if (id === 'archive') {
    await page.locator('.archive-back').click()
    await page.locator('.side-drawer .drawer-header .icon-button').click()
  }
  if (id === 'debt') await page.locator('[aria-label="收起人情簿"]').click()
  if (id === 'power') await page.locator('[aria-label="收起权界纸"]').click()
  if (id === 'rule') await page.locator('[aria-label="收起则例册"]').click()
  if (id === 'save') await page.locator('.start-button').click()
}

async function openStateSurface(id) {
  if (id === 'documentCompareRemembered') {
    await enterFreshToday()
    await page.locator('.main-nav button:has-text("案卷")').click()
    await page.locator('#document-tab-compare').click()
    const row = page.locator('.compare-row').filter({ hasText: '渗水因由' })
    await row.locator('button').nth(0).click()
    await row.locator('button').nth(1).click()
    await page.locator('.remember-button:not([disabled])').click()
    await page.locator('.remember-button.is-done').waitFor({ state: 'visible' })
    return
  }
  if (id === 'officialFreshCitationArchived') {
    await enterFreshToday()
    await page.locator('.main-nav button:has-text("事务")').click()
    await page.locator('.thread-list button:has-text("上宪来文")').click()
    await page.locator('[data-action-id="citation"]').click()
    await page.locator('.action-run').click()
    await page.locator('.review-paper[data-reply-state="archived"] .action-archive-seal').waitFor({ state: 'visible' })
    return
  }
  if (id === 'evidenceFreshLocked') {
    await enterFreshToday()
    await page.locator('.nav-intel').click()
    await page.locator('.evidence-entry').click()
    await page.locator('.evidence-board .chain-note').waitFor({ state: 'visible' })
    return
  }
  if (id === 'evidenceFreshEmpty') {
    await enterFreshToday()
    await page.locator('.nav-intel').click()
    await page.locator('.evidence-entry').click()
    await page.locator('.evidence-board .chain-questions .chain-empty').waitFor({ state: 'visible' })
    return
  }
  if (id === 'evidenceQuestionsReady') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.nav-intel').click()
    await page.locator('.evidence-entry').click()
    await page.locator('.evidence-board .chain-questions article').first().waitFor({ state: 'visible' })
    return
  }
  if (id === 'evidenceExternalShelfReady') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.nav-intel').click()
    await page.locator('.evidence-entry').click()
    await page.locator('.evidence-board [data-external-evidence="E-004"]').click()
    await page.locator('.evidence-board #chain-inspector[data-evidence-ref="E-004"]').waitFor({ state: 'visible' })
    return
  }
  if (id === 'evidenceQuestionExternalReturned') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.nav-intel').click()
    await page.locator('.evidence-entry').click()
    await page.locator('.evidence-board .chain-questions article').nth(4).getByRole('button', { name: '回查问题 5 所据卷外凭据' }).click()
    await page.locator('.evidence-board #chain-inspector[data-evidence-ref="E-004"]').waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '收起原证查验')
    return
  }
  if (id === 'evidenceQuestionLedgerReturned') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.nav-intel').click()
    await page.locator('.evidence-entry').click()
    await page.locator('.evidence-board .chain-questions article').nth(1).getByRole('button', { name: '回查问题 2 所据账证' }).click()
    await page.locator('.ledger-preview-note').waitFor({ state: 'visible' })
    return
  }
  if (id === 'ledgerGapJumpComparison') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("账房")').click()
    await page.locator('.ledger-gap-toggle').click()
    await page.locator('#ledger-gap-paper').getByRole('button', { name: '去并置这两项' }).click()
    await page.locator('.ledger-preview-note').waitFor({ state: 'visible' })
    return
  }
  if (id === 'ledgerSelectionDeselected') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("账房")').click()
    await page.locator('.ledger-folio-tabs').getByRole('tab', { name: '并置', exact: true }).click()
    const row = page.locator('.account-row').filter({ hasText: 'E-001' })
    await row.click()
    await row.click()
    await page.locator('.ledger-preview-list article').waitFor({ state: 'hidden' })
    await page.locator('.selection-placeholder').waitFor({ state: 'visible' })
    return
  }
  if (id === 'epilogueSeamGhost' || id === 'epilogueTabKeyboard') {
    await page.goto(smokeFixtureUrl('day10'), { waitUntil: 'domcontentloaded' })
    await page.locator('.scene-panel').waitFor({ state: 'visible' })
    await page.locator('.main-nav button:has-text("事务")').click()
    await page.locator('.epilogue-entry').click()
    if (id === 'epilogueSeamGhost') {
      await page.locator('.career-seam-trigger').click()
      await page.locator('.career-ghost-toggle').click()
      await page.locator('.career-pages[data-seam-ghost="false"]').waitFor({ state: 'visible' })
      await page.locator('.career-ghost-toggle').click()
      await page.locator('.career-pages[data-seam-ghost="true"]').waitFor({ state: 'visible' })
      await page.locator('.career-seam-close').click()
      await page.locator('#career-seam-slip').waitFor({ state: 'hidden' })
      await page.waitForFunction(() => document.activeElement?.classList.contains('career-seam-trigger') && document.activeElement?.getAttribute('aria-controls') === null)
      await page.locator('.career-seam-trigger').click()
      await page.locator('#career-seam-slip').waitFor({ state: 'visible' })
    } else {
      await page.locator('#career-tab-citation').focus()
      await page.keyboard.press('ArrowRight')
      await page.locator('#career-panel-deeds').waitFor({ state: 'visible' })
    }
    return
  }
  if (id === 'personAskCommitted') {
    await enterFreshToday()
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('.person-card').filter({ hasText: '林绍棠' }).click()
    await page.locator('.drawer-footer .primary-button').click()
    await page.locator('.obtained-claim').waitFor({ state: 'visible' })
    return
  }
  if (id === 'settlementSoilLocked') {
    await enterFreshToday()
    await page.locator('.main-nav button:has-text("今日")').click()
    await page.locator('.scene-atlas-button').click()
    await page.locator('[data-node-id="manor"]').click()
    await page.locator('.atlas-node-inspector .primary-button').click()
    await page.locator('.settlement-scene').waitFor({ state: 'visible' })
    await page.locator('[data-settlement-anchor="soil"]').click()
    await page.locator('.location-inspector').filter({ hasText: '当前尚未签押' }).waitFor({ state: 'visible' })
    return
  }
  if (id === 'locationStationRegisterFresh') {
    await enterFreshToday()
    await page.locator('.main-nav button:has-text("今日")').click()
    await page.locator('.scene-atlas-button').click()
    await page.locator('[data-node-id="station"]').click()
    await page.locator('.atlas-node-inspector .primary-button').click()
    await page.locator('.location-scene').waitFor({ state: 'visible' })
    await page.locator('[data-location-anchor="register"]').click()
    await page.locator('.location-inspector').filter({ hasText: '尚无县署回文' }).waitFor({ state: 'visible' })
    return
  }
  if (id === 'epilogueDeedDocumentExpanded') {
    await page.goto(smokeFixtureUrl('day10'), { waitUntil: 'domcontentloaded' })
    await page.locator('.scene-panel').waitFor({ state: 'visible' })
    await page.locator('.main-nav button:has-text("事务")').click()
    await page.locator('.epilogue-entry').click()
    await page.locator('#career-tab-deeds').click()
    await page.locator('.deeds-timeline button[aria-controls="deed-document"]').click()
    await page.locator('#deed-document').waitFor({ state: 'visible' })
    return
  }
  if (id === 'archiveSecretsUnasked') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('.person-card').filter({ hasText: '赵九河' }).click()
    await page.locator('.archive-entry').click()
    await page.locator('.archive-module').filter({ hasText: '信息与秘密' }).click()
    await page.locator('.person-archive[data-person-id="foreman"] .archive-empty').first().waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.activeElement?.classList.contains('archive-title'))
    return
  }
  if (id === 'evidenceArchiveOriginExpanded') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('.person-card').filter({ hasText: '王慎之' }).click()
    await page.locator('.archive-entry').click()
    await page.locator('.archive-module').filter({ hasText: '历史与公文' }).click()
    await page.locator('.archive-chip.is-link').filter({ hasText: 'E-002' }).click()
    await page.locator('.evidence-board #chain-inspector').waitFor({ state: 'visible' })
    return
  }
  if (id === 'evidenceArchiveExternalExpanded') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('.person-card').filter({ hasText: '顾逢源' }).click()
    await page.locator('.archive-entry').click()
    await page.locator('.archive-module').filter({ hasText: '历史与公文' }).click()
    await page.locator('.archive-chip.is-link').filter({ hasText: 'E-008' }).click()
    await page.locator('.evidence-board #chain-inspector').waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '收起原证查验')
    return
  }
  if (id === 'evidenceArchiveProbeExpanded') {
    await page.goto(smokeFixtureUrl('day10-night'), { waitUntil: 'domcontentloaded' })
    await page.locator('.scene-panel').waitFor({ state: 'visible' })
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('.person-card').filter({ hasText: '赵九河' }).click()
    await page.locator('.archive-entry').click()
    await page.locator('.archive-module').filter({ hasText: '历史与公文' }).click()
    await page.locator('.archive-chip.is-link').filter({ hasText: 'E-007' }).click()
    await page.locator('.evidence-board #chain-inspector').waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '收起原证查验')
    return
  }
  if (id === 'cityGateBoundary') {
    await openAtlasFixture()
    await page.locator('#atlas-tab-city').click()
    await page.locator('[data-city-location="gate"]').click()
    await page.locator('.city-atlas[data-city-location-active="gate"]').waitFor({ state: 'visible' })
    return
  }
  if (id === 'intelligenceFreshEmpty') {
    await enterFreshToday()
    await page.locator('.nav-intel').click()
    await page.locator('.intelligence-records .empty-paper').first().waitFor({ state: 'visible' })
    return
  }
  if (id === 'briefFreshEmpty') {
    await enterFreshToday()
    await page.locator('.main-nav button:has-text("案卷")').click()
    await page.locator('.dossier-inspector-actions button.text-link').filter({ hasText: '据卷拟稿' }).click()
    await page.locator('.brief-empty').waitFor({ state: 'visible' })
    return
  }
  if (id === 'dossierOutcomeEmpty') {
    await enterFreshToday()
    await page.locator('.main-nav button:has-text("案卷")').click()
    await page.locator('#document-tab-dossier').click()
    await page.locator('.dossier-flow [data-entry-id="outcome"]').click()
    await page.locator('.dossier-folio[data-dossier-entry="outcome"] .dossier-empty').waitFor({ state: 'visible' })
    return
  }
  if (id === 'personNameCardBackExpanded') {
    await page.goto(smokeFixtureUrl('day10-night'), { waitUntil: 'domcontentloaded' })
    await page.locator('.scene-panel').waitFor({ state: 'visible' })
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('.person-card').filter({ hasText: '赵九河' }).click()
    await page.locator('.name-card-flip').click()
    await page.locator('.name-card-more').click()
    await page.locator('.name-card[data-face="back"] .name-card-more[aria-expanded="true"]').waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.querySelector('.name-card')?.getAttribute('data-rank-frame-status') === 'loaded')
    return
  }
  if (id === 'personUnknownVeiled') {
    await enterFreshToday()
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('.person-card').filter({ hasText: '顾逢源' }).click()
    await page.locator('.panel-veiled .empty-paper').waitFor({ state: 'visible' })
    return
  }
  if (id === 'settlementMarketLocked') {
    await enterFreshToday()
    await page.locator('.main-nav button:has-text("今日")').click()
    await page.locator('.scene-atlas-button').click()
    await page.locator('[data-node-id="town"]').click()
    await page.locator('.atlas-node-inspector .primary-button').click()
    await page.locator('.settlement-scene').waitFor({ state: 'visible' })
    await page.locator('[data-settlement-anchor="market"]').click()
    await page.locator('.location-inspector').filter({ hasText: '未取得 E-003' }).waitFor({ state: 'visible' })
    return
  }
  if (id === 'epilogueDeedOutcomeExpanded') {
    await page.goto(smokeFixtureUrl('day10'), { waitUntil: 'domcontentloaded' })
    await page.locator('.scene-panel').waitFor({ state: 'visible' })
    await page.locator('.main-nav button:has-text("事务")').click()
    await page.locator('.epilogue-entry').click()
    await page.locator('#career-tab-deeds').click()
    await page.locator('.deeds-timeline button[aria-controls="deed-outcome"]').click()
    await page.locator('#deed-outcome').waitFor({ state: 'visible' })
    return
  }
  if (id === 'evidenceE003Expanded') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.nav-intel').click()
    await page.locator('.evidence-entry').click()
    await page.locator('[data-chain-id="E-003"] .chain-card').click()
    await page.locator('#chain-inspector').waitFor({ state: 'visible' })
    return
  }
  if (id === 'ruleEchoUnknownSelected') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.rule-seal').click()
    await page.locator('#rb-volume-echo').click()
    await page.locator('#rb-clause-echo-unknown').click()
    await page.locator('.rb-correspondence .rb-projection-lines').waitFor({ state: 'visible' })
    return
  }
  if (id === 'powerRiverContext' || id === 'powerReviewContext') {
    const fixture = id === 'powerRiverContext' ? 'day10-night' : 'day8'
    await page.goto(smokeFixtureUrl(fixture), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.power-seal').click()
    await page.locator(id === 'powerRiverContext' ? '#pw-seat-river' : '#pw-seat-review').click()
    await page.locator(id === 'powerRiverContext' ? '.pw-folio[data-seat="river"]' : '.pw-folio[data-seat="review"]').waitFor({ state: 'visible' })
    return
  }
  if (id === 'archiveRelationsNavigate') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('.person-card').filter({ hasText: '王慎之' }).click()
    await page.locator('.archive-entry').click()
    await page.locator('.archive-module').filter({ hasText: '关系网络' }).click()
    await page.locator('.archive-node').filter({ hasText: '林绍棠 · 共事' }).click()
    await page.locator('.person-archive[data-person-id="xiancheng"]').waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.activeElement?.classList.contains('archive-title'))
    return
  }
  if (id === 'epilogueDeedPeopleExpanded') {
    await page.goto(smokeFixtureUrl('day10-night'), { waitUntil: 'domcontentloaded' })
    await page.locator('.scene-panel').waitFor({ state: 'visible' })
    await page.locator('.main-nav button:has-text("事务")').click()
    await page.locator('.epilogue-entry').click()
    await page.locator('#career-tab-deeds').click()
    await page.locator('.deeds-timeline button[aria-controls="deed-people"]').click()
    await page.locator('#deed-people').waitFor({ state: 'visible' })
    return
  }
  if (id === 'dossierReviewEmpty') {
    await enterFreshToday()
    await page.locator('.main-nav button:has-text("案卷")').click()
    await page.locator('#document-tab-dossier').click()
    await page.locator('.dossier-flow [data-entry-id="review"]').click()
    await page.locator('.dossier-folio[data-dossier-entry="review"] .dossier-empty').waitFor({ state: 'visible' })
    return
  }
  if (id === 'documentOriginal') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("案卷")').click()
    await page.locator('#document-tab-original').click()
    await page.locator('#document-panel[data-doc-mode="original"]').waitFor({ state: 'visible' })
    return
  }
  if (id === 'dossierEvidenceEmpty') {
    await enterFreshToday()
    await page.locator('.main-nav button:has-text("案卷")').click()
    await page.locator('.dossier-flow [data-entry-id="evidence"]').click()
    await page.locator('.dossier-folio[data-dossier-entry="evidence"] .dossier-empty').waitFor({ state: 'visible' })
    return
  }
  if (id === 'evidenceE002Expanded') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.nav-intel').click()
    await page.locator('.evidence-entry').click()
    await page.locator('[data-chain-id="E-002"] .chain-card').click()
    await page.locator('#chain-inspector').waitFor({ state: 'visible' })
    return
  }
  if (id === 'powerEchoGift' || id === 'powerCommissionContext') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.power-seal').click()
    if (id === 'powerEchoGift') {
      await page.locator('#pw-echo-tab-gift').click()
      await page.locator('.pw-echo .pw-audience').first().waitFor({ state: 'visible' })
    } else {
      await page.locator('#pw-seat-commission').click()
      await page.locator('.pw-folio[data-seat="commission"]').waitFor({ state: 'visible' })
    }
    return
  }
  if (id === 'profilePower') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.nav-profile').click()
    await page.locator('.profile-anchors button').filter({ hasText: '权' }).click()
    await page.waitForFunction(() => {
      const rect = document.querySelector('#profile-sec-power')?.getBoundingClientRect()
      return Boolean(rect && rect.top >= -1 && rect.top < window.innerHeight)
    })
    return
  }
  if (id === 'archiveSecrets') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('.person-card').filter({ hasText: '王慎之' }).click()
    await page.locator('.archive-entry').click()
    await page.locator('.archive-module').filter({ hasText: '信息与秘密' }).click()
    await page.locator('.person-archive[data-person-id="zhubu"] .obtained-claim').waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.activeElement?.classList.contains('archive-title'))
    return
  }
  if (id === 'epilogueDeedPlanExpanded') {
    await page.goto(smokeFixtureUrl('day10'), { waitUntil: 'domcontentloaded' })
    await page.locator('.scene-panel').waitFor({ state: 'visible' })
    await page.locator('.main-nav button:has-text("事务")').click()
    await page.locator('.epilogue-entry').click()
    await page.locator('#career-tab-deeds').click()
    await page.locator('.deeds-timeline button[aria-controls="deed-plan"]').click()
    await page.locator('#deed-plan').waitFor({ state: 'visible' })
    return
  }
  if (id === 'dossierEvidenceSelected') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("案卷")').click()
    await page.locator('.dossier-flow [data-entry-id="evidence"]').click()
    await page.locator('.dossier-folio[data-dossier-entry="evidence"] .dossier-comparison-list').waitFor({ state: 'visible' })
    return
  }
  if (id === 'ruleLongActionSelected') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.rule-seal').click()
    await page.locator('#rb-volume-time').click()
    await page.locator('#rb-clause-time-long').click()
    await page.locator('.rb-correspondence .rb-projection-lines').waitFor({ state: 'visible' })
    return
  }
  if (id === 'powerEchoPlan') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.power-seal').click()
    await page.locator('#pw-echo-tab-plan').click()
    await page.locator('.pw-echo .pw-audience').first().waitFor({ state: 'visible' })
    return
  }
  if (id === 'archiveZhubuPlayer') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('.person-card').filter({ hasText: '王慎之' }).click()
    await page.locator('.archive-entry').click()
    await page.locator('.archive-module').filter({ hasText: '玩家关系' }).click()
    await page.locator('.person-archive[data-person-id="zhubu"] .archive-tokens').waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.activeElement?.classList.contains('archive-title'))
    return
  }
  if (id === 'documentCompareFocused') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("案卷")').click()
    await page.locator('#document-tab-compare').click()
    await page.locator('.compare-row').filter({ hasText: '险工范围' }).locator('button').first().click()
    await page.locator('.compare-row.is-focused button[aria-pressed="true"]').waitFor({ state: 'visible' })
    return
  }
  if (id === 'dossierReviewSelected') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("案卷")').click()
    await page.locator('.dossier-flow [data-entry-id="review"]').click()
    await page.locator('.dossier-folio[data-dossier-entry="review"] .dossier-action-slips').waitFor({ state: 'visible' })
    return
  }
  if (id === 'ruleClauseSelected') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.rule-seal').click()
    await page.locator('#rb-volume-ledger').click()
    await page.locator('#rb-clause-ledger-cause').click()
    await page.locator('.rb-correspondence .rb-projection-lines').waitFor({ state: 'visible' })
    return
  }
  if (id === 'powerEchoOutcome') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.power-seal').click()
    await page.locator('#pw-echo-tab-outcome').click()
    await page.locator('.pw-echo .pw-audience').first().waitFor({ state: 'visible' })
    return
  }
  if (id === 'archiveTraits') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('.person-card').filter({ hasText: '王慎之' }).click()
    await page.locator('.archive-entry').click()
    await page.locator('.archive-module').filter({ hasText: '能力与称号' }).click()
    await page.locator('.person-archive[data-person-id="zhubu"] .panel-radars').waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.activeElement?.classList.contains('archive-title'))
    return
  }
  if (id === 'banquetDaytimeBlocked') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("今日")').click()
    await page.locator('.hotspot-invitation').click()
    await page.locator('.banquet-modal .rb-why-not').waitFor({ state: 'visible' })
    return
  }
  if (id === 'worldExposureExpanded') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card').waitFor({ state: 'visible' })
    await page.locator('.world-exposure-toggle').click()
    await page.locator('#world-exposure-sheet').waitFor({ state: 'visible' })
    return
  }
  if (id === 'dossierOutcome') {
    await page.goto(smokeFixtureUrl('day10'), { waitUntil: 'domcontentloaded' })
    await page.locator('.scene-panel').waitFor({ state: 'visible' })
    await page.locator('.main-nav button:has-text("案卷")').click()
    await page.locator('.dossier-flow [data-entry-id="outcome"]').click()
    await page.locator('.dossier-outcome').waitFor({ state: 'visible' })
    return
  }
  if (id === 'powerStudy') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.power-seal').click()
    await page.locator('#pw-seat-study').click()
    await page.locator('.pw-folio[data-seat="study"]').waitFor({ state: 'visible' })
    return
  }
  if (id === 'archiveZhubuHistory') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('.person-card').filter({ hasText: '王慎之' }).click()
    await page.locator('.archive-entry').click()
    await page.locator('.archive-module').filter({ hasText: '历史与公文' }).click()
    await page.locator('.person-archive[data-person-id="zhubu"] .archive-chip.is-link').waitFor({ state: 'visible' })
    await page.waitForFunction(() => document.activeElement?.classList.contains('archive-title'))
    return
  }
  if (id === 'todayOutcome') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.desk-tab').click()
    await page.locator('.desk-sheet .outcome-slip').waitFor({ state: 'visible' })
    await page.locator('.desk-sheet .outcome-slip').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'peopleDebtFocused') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('#people-tab-network').click()
    await page.locator('.network-node').filter({ hasText: '林绍棠' }).click()
    await page.locator('.network-debt-open').click()
    await page.locator('.debt-entry[data-person-id="xiancheng"][data-debt-focus="true"]').waitFor({ state: 'visible' })
    return
  }
  if (id === 'briefImpeach') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("事务")').click()
    await page.locator('button:has-text("拟详文")').click()
    await page.locator('.brief-tabs [role="tab"]').filter({ hasText: '揭' }).click()
    await page.locator('.brief-sheet[aria-label="揭拟稿"]').waitFor({ state: 'visible' })
    return
  }
  if (id === 'profileAccum') {
    await page.goto(smokeFixtureUrl('day10-night'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.nav-profile').click()
    await page.locator('.profile-anchors button').filter({ hasText: '积累' }).click()
    await page.waitForFunction(() => {
      const section = document.querySelector('#profile-sec-accum')
      const rect = section?.getBoundingClientRect()
      return Boolean(rect && rect.top >= -1 && rect.top < window.innerHeight)
    })
    return
  }
  if (id === 'evidencePartialUnlock') {
    await enterFreshToday()
    await page.locator('.main-nav button:has-text("账房")').click()
    await page.locator('.ledger-head-actions button').filter({ hasText: '细查旧册' }).click()
    await page.locator('.account-row').filter({ hasText: 'E-002' }).waitFor({ state: 'visible' })
    await page.locator('.nav-intel').click()
    await page.locator('.evidence-entry').click()
    await page.locator('.evidence-board .chain-strip').waitFor({ state: 'visible' })
    return
  }
  if (id === 'evidenceRovingEnd' || id === 'evidenceComparisonFocused') {
    await openEvidenceFixture()
    if (id === 'evidenceRovingEnd') {
      await page.locator('[data-chain-id="E-001"] .chain-card').focus()
      await page.keyboard.press('End')
    } else {
      await page.locator('.comparison-card[data-comparison-id="B-1"] .text-link').focus()
    }
    return
  }
  if (id === 'epilogueDeedExpanded') {
    await openEpilogueFixture('day10')
    await page.locator('#career-tab-deeds').click()
    await page.locator('.deeds-timeline button[aria-controls="deed-ledger"]').click()
    await page.locator('#deed-ledger').waitFor({ state: 'visible' })
    await page.locator('#deed-ledger').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'epilogueReadAcrossExpanded') {
    await openEpilogueFixture('day10-night')
    await page.locator('#career-tab-legacy').click()
    await page.locator('.read-across-longbar button').click()
    await page.locator('.read-across[data-readacross-expanded="true"]').waitFor({ state: 'visible' })
    await page.locator('.read-across-longbar').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'epilogueLedgerReturned') {
    await openEpilogueFixture('day10')
    await page.locator('#career-tab-legacy').click()
    await page.locator('.read-across-col.is-ledger button').filter({ hasText: '回账房' }).click()
    await page.locator('.ledger-section').waitFor({ state: 'visible' })
    await page.locator('.return-chip').click()
    await page.waitForFunction(() => {
      const tabs = document.querySelectorAll('#career-tab-legacy')
      const tab = tabs[tabs.length - 1]
      const chip = Array.from(document.querySelectorAll('.return-chip')).some(item => item.getClientRects().length > 0)
      return tab?.getAttribute('aria-selected') === 'true' && document.activeElement === tab && !chip
    }, null, { timeout: 10000 })
    await page.locator('#career-panel-legacy').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'evidencePinExpanded' || id === 'evidenceCardExpanded' || id === 'evidenceLedgerSelected' || id === 'evidenceLedgerReturned') {
    await openEvidenceFixture()
    if (id === 'evidencePinExpanded') {
      await page.locator('.chain-source-pin > summary').first().click()
      await page.locator('.chain-source-pin[open]').first().waitFor({ state: 'visible' })
      return
    }
    await page.locator('[data-chain-id="E-001"] .chain-card').click()
    await page.locator('#chain-inspector').waitFor({ state: 'visible' })
    const link = page.locator('#chain-inspector .text-link')
    await link.scrollIntoViewIfNeeded()
    if (id === 'evidenceCardExpanded') return
    if (id === 'evidenceLedgerSelected') {
      await link.click()
      await page.locator('.ledger-section').waitFor({ state: 'visible' })
      await page.locator('.account-row[aria-pressed="true"]').scrollIntoViewIfNeeded()
      return
    }
    const viewport = page.viewportSize()
    if (await page.locator('.evidence-board .evidence-scroll').last().evaluate(node => node.scrollHeight <= node.clientHeight)) await page.setViewportSize({ width: viewport.width, height: 420 })
    await activateSource(link, id, '.evidence-board .evidence-scroll')
    await page.locator('.ledger-section').waitFor({ state: 'visible' })
    await clickReturn('.return-chip')
    await waitForReturn(id, '.evidence-board .evidence-scroll')
    return
  }
  if (id === 'banquet') {
    await page.goto(smokeFixtureUrl('day10-night'), { waitUntil: 'domcontentloaded' })
    await page.locator('.scene-panel').waitFor({ state: 'visible' })
    await page.locator('.main-nav button:has-text("今日")').click()
    await page.locator('.hotspot-invitation').click()
  }
  if (id === 'summary') await page.locator('button:has-text("闭门查旧册")').click()
  if (['officialFreshEndorse', 'officialFreshCommissioner', 'officialFreshFiles', 'officialFreshCitation', 'officialFreshImpeach', 'officialImpeachConfirm', 'officialImpeachConfirmed', 'officialEndorseConfirmed'].includes(id)) {
    await enterFreshToday()
    await page.locator('.main-nav button:has-text("事务")').click()
    await page.locator('.thread-list button:has-text("上宪来文")').click()
    const action = { officialFreshEndorse: 'endorse', officialFreshCommissioner: 'commissioner', officialFreshFiles: 'files', officialFreshCitation: 'citation', officialFreshImpeach: 'impeach', officialImpeachConfirm: 'impeach', officialImpeachConfirmed: 'impeach', officialEndorseConfirmed: 'endorse' }[id]
    await page.locator(`[data-action-id="${action}"]`).click()
    if (['officialImpeachConfirm', 'officialImpeachConfirmed', 'officialEndorseConfirmed'].includes(id)) await page.locator('.action-run').click()
    if (id === 'officialImpeachConfirmed') await page.locator('.action-confirm .danger-button').click()
    return
  }
  if (id.startsWith('official')) {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("事务")').click()
    await page.locator('.thread-list button:has-text("上宪来文")').click()
    if (id !== 'official') {
      await page.locator('[data-action-id="suppress"]').click()
      if (id === 'officialConfirm' || id === 'officialConfirmed') await page.locator('.action-run').click()
      if (id === 'officialConfirmed') await page.locator('.action-confirm .danger-button').click()
    }
  }
  if (['epilogue', 'epilogueCorner', 'epilogueDeeds', 'epilogueReckoning', 'epilogueLegacy'].includes(id)) {
    await page.goto(smokeFixtureUrl('day10'), { waitUntil: 'domcontentloaded' })
    await page.locator('.scene-panel').waitFor({ state: 'visible' })
    await page.locator('.main-nav button:has-text("事务")').click()
    await page.locator('.epilogue-entry').click()
    if (id === 'epilogueCorner') await page.locator('.career-folio-corner').click()
    const tab = { epilogueDeeds: 'deeds', epilogueReckoning: 'reckoning', epilogueLegacy: 'legacy' }[id]
    if (tab) await page.locator(`#career-tab-${tab}`).click()
  }
}

async function closeStateSurface(id) {
  if (id === 'evidenceFreshEmpty' || id === 'evidenceQuestionsReady') await page.locator('[aria-label="收起并置"]').click()
  if (id === 'evidenceQuestionLedgerReturned') {
    await page.locator('.return-chip').click()
    await page.locator('.evidence-board').waitFor({ state: 'visible' })
    await page.locator('[aria-label="收起并置"]').click()
  }
  if (id === 'epilogueSeamGhost' || id === 'epilogueTabKeyboard') await page.locator('[aria-label="收起考语与行状"]').click()
  if (id === 'documentCompareRemembered') await page.locator('.document-close').click()
  if (id === 'evidenceFreshLocked' || id === 'evidenceArchiveOriginExpanded' || id === 'evidenceArchiveExternalExpanded' || id === 'evidenceArchiveProbeExpanded' || id === 'evidenceExternalShelfReady' || id === 'evidenceQuestionExternalReturned') await page.locator('[aria-label="收起并置"]').click()
  if (id === 'personAskCommitted') await page.locator('.side-drawer .drawer-header .icon-button').click()
  if (id === 'settlementSoilLocked') await page.locator('[aria-label="收起镇庄场景"]').click()
  if (id === 'locationStationRegisterFresh') await page.locator('[aria-label="收起地点场景"]').click()
  if (id === 'epilogueDeedDocumentExpanded') await page.locator('[aria-label="收起考语与行状"]').click()
  if (id === 'archiveSecretsUnasked') {
    await page.locator('.archive-back').click()
    await page.locator('.side-drawer .drawer-header .icon-button').click()
  }
  if (id === 'cityGateBoundary') await page.locator('[aria-label="收起舆图"]').click()
  if (id === 'intelligenceFreshEmpty') await page.locator('.intelligence-drawer .drawer-header .icon-button').click()
  if (id === 'briefFreshEmpty') await page.locator('[aria-label="收起文书拟稿"]').click()
  if (id === 'dossierOutcomeEmpty') await page.locator('.document-close').click()
  if (id === 'personNameCardBackExpanded' || id === 'personUnknownVeiled') await page.locator('.side-drawer .drawer-header .icon-button').click()
  if (id === 'settlementMarketLocked') await page.locator('[aria-label="收起镇庄场景"]').click()
  if (id === 'epilogueDeedOutcomeExpanded') await page.locator('[aria-label="收起考语与行状"]').click()
  if (id === 'evidenceE003Expanded') await page.locator('[aria-label="收起并置"]').click()
  if (id === 'ruleEchoUnknownSelected') await page.locator('[aria-label="收起则例册"]').click()
  if (id === 'powerRiverContext' || id === 'powerReviewContext') await page.locator('[aria-label="收起权界纸"]').click()
  if (id === 'archiveRelationsNavigate') {
    await page.locator('.archive-back').click()
    await page.locator('.side-drawer .drawer-header .icon-button').click()
  }
  if (id === 'epilogueDeedPeopleExpanded') await page.locator('[aria-label="收起考语与行状"]').click()
  if (id === 'dossierReviewEmpty') await page.locator('.document-close').click()
  if (id === 'documentOriginal' || id === 'dossierEvidenceEmpty') await page.locator('.document-close').click()
  if (id === 'evidenceE002Expanded') await page.locator('[aria-label="收起并置"]').click()
  if (id === 'powerEchoGift' || id === 'powerCommissionContext') await page.locator('[aria-label="收起权界纸"]').click()
  if (id === 'profilePower') await page.locator('[aria-label="合上履历"]').click()
  if (id === 'archiveSecrets') {
    await page.locator('.archive-back').click()
    await page.locator('.side-drawer .drawer-header .icon-button').click()
  }
  if (id === 'epilogueDeedPlanExpanded') await page.locator('[aria-label="收起考语与行状"]').click()
  if (id === 'dossierEvidenceSelected') await page.locator('.document-close').click()
  if (id === 'ruleLongActionSelected') await page.locator('[aria-label="收起则例册"]').click()
  if (id === 'powerEchoPlan') await page.locator('[aria-label="收起权界纸"]').click()
  if (id === 'archiveZhubuPlayer') {
    await page.locator('.archive-back').click()
    await page.locator('.side-drawer .drawer-header .icon-button').click()
  }
  if (id === 'documentCompareFocused' || id === 'dossierReviewSelected') await page.locator('.document-close').click()
  if (id === 'ruleClauseSelected') await page.locator('[aria-label="收起则例册"]').click()
  if (id === 'powerEchoOutcome') await page.locator('[aria-label="收起权界纸"]').click()
  if (id === 'archiveTraits') {
    await page.locator('.archive-back').click()
    await page.locator('.side-drawer .drawer-header .icon-button').click()
  }
  if (id === 'banquetDaytimeBlocked') {
    await page.locator('[aria-label="收起请帖"]').focus()
    await page.keyboard.press('Enter')
  }
  if (id === 'worldExposureExpanded') await page.locator('.world-later').click()
  if (id === 'dossierOutcome') await page.locator('.document-close').click()
  if (id === 'powerStudy') await page.locator('[aria-label="收起权界纸"]').click()
  if (id === 'archiveZhubuHistory') {
    await page.locator('.archive-back').click()
    await page.locator('.side-drawer .drawer-header .icon-button').click()
  }
  if (id === 'todayOutcome') await page.locator('[aria-label="关闭今日案头"]').click()
  if (id === 'peopleDebtFocused') await page.locator('[aria-label="收起人情簿"]').click()
  if (id === 'briefImpeach') await page.locator('[aria-label="收起文书拟稿"]').click()
  if (id === 'profileAccum') await page.locator('[aria-label="合上履历"]').click()
  if (['evidencePinExpanded', 'evidenceCardExpanded', 'evidenceLedgerReturned', 'evidencePartialUnlock', 'evidenceRovingEnd', 'evidenceComparisonFocused'].includes(id)) await page.locator('[aria-label="收起并置"]').click()
  if (id === 'evidenceLedgerReturned') await page.setViewportSize({ width: page.viewportSize().width, height: 900 })
  if (id === 'summary') await page.locator('.day-summary > .primary-button').click()
  if (id.startsWith('official')) await page.locator('[aria-label="收起来文"]').click()
  if (['epilogue', 'epilogueCorner', 'epilogueDeeds', 'epilogueReckoning', 'epilogueLegacy', 'epilogueDeedExpanded', 'epilogueReadAcrossExpanded', 'epilogueLedgerReturned'].includes(id)) await page.locator('[aria-label="收起考语与行状"]').click()
}

const syntheticNarrative = JSON.stringify({
  beat: { scene: '县衙 · 签押房', present: ['王慎之', '你'], mood: '试探' },
  title: '翻检旧册',
  scene: '县衙 · 签押房',
  present: '王慎之 你',
  known: '两版呈文的工法措辞不同。',
  body: '王慎之把旧册推到灯下，指尖停在运输损耗那一行。你不作声，只把两版呈文并在一处，看他先翻哪一页。',
  options: [
    { label: '记下这次翻检', hint: '只留已办，不添凭据', effect: 'log-done', result: '旧册已经翻检，两版呈文仍并排放在灯下。', refs: [] },
    { label: '留待后核', hint: '保留未决，不推进事务', effect: 'log-stuck', result: '运输损耗仍留作未决，旧册没有合上。', refs: [] },
  ],
})
const narrativeMockUrl = 'https://api.deepseek.com/v1/chat/completions'
const narrativeMockBody = `data: ${JSON.stringify({ choices: [{ delta: { content: syntheticNarrative }, finish_reason: 'stop' }], usage: { prompt_tokens: 0, completion_tokens: syntheticNarrative.length } })}\n\ndata: [DONE]\n\n`
let releaseNarrativeMock = async () => {}

async function installNarrativeMock(hold) {
  releaseNarrativeMock = async () => {}
  await page.unroute(narrativeMockUrl)
  await page.route(narrativeMockUrl, route => {
    if (!hold) return route.fulfill({ status: 200, contentType: 'text/event-stream', body: narrativeMockBody })
    releaseNarrativeMock = () => route.fulfill({ status: 200, contentType: 'text/event-stream', body: narrativeMockBody })
  })
}

async function installNarrativeFailure() {
  releaseNarrativeMock = async () => {}
  await page.unroute(narrativeMockUrl)
  await page.route(narrativeMockUrl, route => route.fulfill({ status: 503, contentType: 'text/plain', body: 'synthetic unavailable' }))
}

async function enterFreshToday() {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => {
    localStorage.clear()
    return new Promise(resolve => {
      const request = indexedDB.deleteDatabase('guanyuan-world-saves')
      request.onsuccess = request.onerror = request.onblocked = () => resolve(true)
    })
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.goal-card').first().click()
  await page.locator('button:has-text("以此立志，进入第一日")').click()
}

async function openSavePanel() {
  await enterFreshToday()
  await page.locator('.goal-seal').click()
  await page.locator('.save-folio-head').click()
  await page.locator('.save-folio-library').waitFor({ state: 'visible' })
}

async function openIntelligenceFixture(fixture = 'day8') {
  await page.goto(smokeFixtureUrl(fixture), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
  await page.locator('.nav-intel').click()
  await page.locator('.intelligence-drawer .intelligence-records').last().waitFor({ state: 'visible' })
}

async function openEvidenceFixture() {
  await openIntelligenceFixture()
  await page.locator('.evidence-entry').click()
  await page.locator('.evidence-board .chain-strip').waitFor({ state: 'visible' })
}

async function openLedgerFixture(fixture = 'day8') {
  await page.goto(smokeFixtureUrl(fixture), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
  await page.locator('.main-nav button:has-text("账房")').click()
  await page.locator('.ledger-section').waitFor({ state: 'visible' })
}

async function openEpilogueFixture(fixture = 'day10') {
  await page.goto(smokeFixtureUrl(fixture), { waitUntil: 'domcontentloaded' })
  await page.locator('.scene-panel').waitFor({ state: 'visible' })
  await page.locator('.main-nav button:has-text("事务")').click()
  await page.locator('.epilogue-entry').click()
  await page.locator('.career-record').waitFor({ state: 'visible' })
}

async function openAtlasFixture() {
  await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
  await page.locator('.main-nav button:has-text("今日")').click()
  await page.locator('.scene-atlas-button').click()
  await page.locator('.atlas-drawer').waitFor({ state: 'visible' })
}

async function activateSource(pin, id, scrollSelector) {
  await pin.focus()
  const root = page.locator(scrollSelector).last()
  let expected = await root.evaluate(node => node.scrollTop)
  if (expected <= 0) {
    const moved = await root.evaluate(node => {
      const max = node.scrollHeight - node.clientHeight
      if (max <= 0) return false
      node.scrollTop = Math.min(120, max)
      return true
    })
    if (moved) {
      await pin.evaluate(node => node.focus({ preventScroll: true }))
      expected = await root.evaluate(node => node.scrollTop)
    }
  }
  if (expected <= 0) throw new Error(`${id} 回查起点滚动为 0，无法证明恢复`)
  returnExpectations.set(id, expected)
  await page.keyboard.press('Enter')
}

async function clickReturn(fallbackSelector) {
  const chip = page.locator('.return-chip')
  if (await chip.isVisible()) await chip.click()
  else await page.locator(fallbackSelector).click()
}

async function waitForReturn(id, scrollSelector) {
  const expected = returnExpectations.get(id)
  await page.locator(scrollSelector).last().waitFor({ state: 'visible' })
  await page.waitForFunction(({ selector, top }) => {
    const roots = document.querySelectorAll(selector)
    const root = roots[roots.length - 1]
    return root?.dataset.scrollRestored === 'done' && Math.abs(root.scrollTop - top) <= 2
  }, { selector: scrollSelector, top: expected }, { timeout: 10000 })
}

async function openFeatureSurface(id) {
  if (id === 'ledgerHearsayCompared') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("账房")').click()
    await page.locator('.ledger-folio-tabs').getByRole('tab', { name: '并置', exact: true }).click()
    await page.locator('.account-row').filter({ hasText: 'E-001' }).click()
    await page.locator('.account-row').filter({ hasText: 'P-006' }).click()
    await page.locator('.ledger-preview-note').waitFor({ state: 'visible' })
    await page.locator('.ledger-selection-preview').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'documentCompareReady') {
    await enterFreshToday()
    await page.locator('.main-nav button:has-text("案卷")').click()
    await page.locator('#document-tab-compare').click()
    const row = page.locator('.compare-row').filter({ hasText: '渗水因由' })
    await row.locator('button').nth(0).click()
    await row.locator('button').nth(1).click()
    await page.locator('.remember-button:not([disabled])').waitFor({ state: 'visible' })
    return
  }
  if (id === 'ledgerBorrowDebtCompared') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("账房")').click()
    await page.locator('.ledger-folio-tabs').getByRole('tab', { name: '并置', exact: true }).click()
    await page.locator('.account-row').filter({ hasText: 'E-002' }).click()
    await page.locator('.account-row').filter({ hasText: 'E-003' }).click()
    await page.locator('.ledger-preview-note').waitFor({ state: 'visible' })
    await page.locator('.ledger-selection-preview').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'settlementMarketUnlocked') {
    await openAtlasFixture()
    await page.locator('[data-node-id="town"]').click()
    await page.locator('.atlas-node-inspector .primary-button').click()
    await page.locator('.settlement-scene').waitFor({ state: 'visible' })
    await page.locator('[data-settlement-anchor="market"]').click()
    await page.locator('.location-inspector').filter({ hasText: '粮商旧欠票据已经取得' }).waitFor({ state: 'visible' })
    return
  }
  if (id === 'affairsTokenCompareReordered') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("事务")').click()
    await page.locator('#affairs-tab-tokens').click()
    await page.locator('[aria-label="查验以工代赈牌式"]').click()
    await page.locator('.policy-inspector-actions .primary-button').click()
    await page.locator('[aria-label="查验清丈牌式"]').click()
    await page.locator('.policy-inspector-actions .primary-button').click()
    await page.locator('[aria-label="前移清丈"]').click()
    await page.locator('.policy-compare-slots article').first().waitFor({ state: 'visible' })
    await page.locator('.policy-comparison').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'ledgerMaterialTransit') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("账房")').click()
    await page.locator('.ledger-folio-tabs').getByRole('tab', { name: '料账', exact: true }).click()
    await page.locator('.material-segment').filter({ hasText: '在途' }).click()
    await page.locator('.material-focus-paper.focus-transit').waitFor({ state: 'visible' })
    await page.locator('.material-focus-paper.focus-transit').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'profileRepute') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.nav-profile').click()
    await page.locator('.profile-anchors button').filter({ hasText: '望' }).click()
    await page.waitForFunction(() => {
      const rect = document.querySelector('#profile-sec-repute')?.getBoundingClientRect()
      return Boolean(rect && rect.top >= -1 && rect.top < window.innerHeight)
    })
    return
  }
  if (id === 'ledgerMaterialArrived') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("账房")').click()
    await page.locator('.ledger-folio-tabs').getByRole('tab', { name: '料账', exact: true }).click()
    await page.locator('.material-segment').filter({ hasText: '已到场' }).click()
    await page.locator('.material-focus-paper.focus-arrived').waitFor({ state: 'visible' })
    await page.locator('.material-focus-paper.focus-arrived').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'lifeAccountPrivate') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("生活")').click()
    await page.locator('.life-account-button').filter({ hasText: '私囊' }).click()
    await page.locator('.life-account-inspector').filter({ hasText: '私囊 · 账页查验' }).waitFor({ state: 'visible' })
    await page.locator('.life-account-inspector').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'lifeHomeKitchen') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("生活")').click()
    await page.locator('#life-tab-home').click()
    await page.locator('.space-index-row').filter({ hasText: '厨房' }).click()
    await page.locator('.space-inspector').filter({ hasText: '家用入私囊 大额另记' }).waitFor({ state: 'visible' })
    await page.locator('.space-inspector').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'lifeStreetFirm') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("生活")').click()
    await page.locator('#life-tab-street').click()
    await page.locator('.space-index-row[data-street-id="firm"]').click()
    await page.locator('.space-inspector[data-station-id="firm"]').waitFor({ state: 'visible' })
    await page.locator('.space-inspector[data-station-id="firm"]').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'briefPetition') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("事务")').click()
    await page.locator('button:has-text("拟详文")').click()
    await page.locator('.brief-tabs [role="tab"]').filter({ hasText: '禀帖' }).click()
    await page.locator('.brief-sheet[aria-label="禀帖拟稿"]').waitFor({ state: 'visible' })
    return
  }
  if (id === 'profileWealth') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.nav-profile').click()
    await page.locator('.profile-anchors button').filter({ hasText: '财' }).click()
    await page.waitForFunction(() => {
      const rect = document.querySelector('#profile-sec-wealth')?.getBoundingClientRect()
      return Boolean(rect && rect.top >= -1 && rect.top < window.innerHeight)
    })
    return
  }
  if (id === 'lifeAccountSelected') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("生活")').click()
    await page.locator('.life-account-button').filter({ hasText: '公帑' }).click()
    await page.locator('.life-account-inspector').filter({ hasText: '公帑 · 账页查验' }).waitFor({ state: 'visible' })
    await page.locator('.life-account-inspector').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'ledgerMaterialFocus') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("账房")').click()
    await page.locator('.ledger-folio-tabs').getByRole('tab', { name: '料账', exact: true }).click()
    await page.locator('.material-segment').filter({ hasText: '未发' }).click()
    await page.locator('.material-focus-paper.focus-unsent').waitFor({ state: 'visible' })
    await page.locator('.material-focus-paper.focus-unsent').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'briefGloss') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("事务")').click()
    await page.locator('button:has-text("拟详文")').click()
    await page.locator('.brief-actions button').filter({ hasText: '看横排释文' }).click()
    await page.locator('.brief-sheet.is-gloss').waitFor({ state: 'visible' })
    return
  }
  if (id === 'atlasFolded' || id === 'atlasUnknownEmpty') {
    await openAtlasFixture()
    if (id === 'atlasFolded') {
      await page.locator('.atlas-fold-toggle').click()
      await page.locator('.atlas-map-paper[data-folded="true"]').waitFor({ state: 'visible' })
    } else {
      await page.locator('[data-node-id="unknown"]').click()
      await page.locator('.atlas-unknown-empty').waitFor({ state: 'visible' })
    }
    return
  }
  if (id === 'ferryTicketEmpty') {
    await openAtlasFixture()
    await page.locator('[data-node-id="ferry"]').click()
    await page.locator('.atlas-node-inspector .primary-button').click()
    await page.locator('.location-scene').waitFor({ state: 'visible' })
    await page.locator('[data-location-anchor="ticket"]').click()
    await page.locator('.location-empty').filter({ hasText: '渡票与船期未详' }).waitFor({ state: 'visible' })
    return
  }
  if (id === 'settlementSoilPlanned') {
    await openAtlasFixture()
    await page.locator('[data-node-id="manor"]').click()
    await page.locator('.atlas-node-inspector .primary-button').click()
    await page.locator('.settlement-scene').waitFor({ state: 'visible' })
    await page.locator('[data-settlement-anchor="soil"]').click()
    await page.locator('.location-inspector').filter({ hasText: '抢护委牌已经签押' }).waitFor({ state: 'visible' })
    return
  }
  if (id === 'peopleCollectionClosed') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('#people-tab-collection').click()
    await page.locator('.collection-book-toggle').click()
    await page.locator('.silk-book-cover').waitFor({ state: 'visible' })
    return
  }
  if (id === 'peopleCollectionPast') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('#people-tab-collection').click()
    await page.locator('#collection-tab-past').click()
    await page.locator('#collection-panel-past .collection-empty-spread').waitFor({ state: 'visible' })
    return
  }
  if (id === 'lifeGiftSecond') {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("生活")').click()
    await page.locator('#life-tab-gift').click()
    await page.locator('.gift-entry').nth(1).click()
    await page.locator('.gift-inspector').filter({ hasText: '第 02 笔' }).waitFor({ state: 'visible' })
    await page.locator('.gift-inspector').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'atlasRouteSelected') {
    await openAtlasFixture()
    await page.locator('.atlas-route[aria-label="查验路段 县治—河湾"]').focus()
    await page.keyboard.press('Enter')
    await page.locator('.atlas-route-inspector').waitFor({ state: 'visible' })
    return
  }
  if (id === 'atlasJourneyFerry') {
    await openAtlasFixture()
    await page.locator('.atlas-node-inspector .primary-button').click()
    await page.locator('.journey-route-options button').filter({ hasText: '绕河湾' }).click()
    await page.locator('.journey-confirm-paper').filter({ hasText: '河湾绕行' }).waitFor({ state: 'visible' })
    await page.locator('.journey-confirm-paper').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'cityStreetTea') {
    await openAtlasFixture()
    await page.locator('#atlas-tab-city').click()
    await page.locator('[data-city-location="street"]').click()
    await page.locator('[data-street-id="tea"]').click()
    await page.locator('.city-atlas[data-city-location-active="tea"][data-street-active="tea"]').waitFor({ state: 'visible' })
    return
  }
  if (id === 'settlementTombsRecorded') {
    await openAtlasFixture()
    await page.locator('[data-node-id="manor"]').click()
    await page.locator('.atlas-node-inspector .primary-button').click()
    await page.locator('.settlement-scene').waitFor({ state: 'visible' })
    await page.locator('[data-settlement-anchor="tombs"]').click()
    await page.locator('.location-inspector').filter({ hasText: '接风宴取舍已经留痕' }).waitFor({ state: 'visible' })
    return
  }
  if (id === 'ledgerGapExpanded' || id === 'ledgerSingleSelected' || id === 'ledgerRemembered') {
    await openLedgerFixture()
    if (id === 'ledgerGapExpanded') {
      await page.locator('.ledger-gap-toggle').click()
      await page.locator('#ledger-gap-paper').waitFor({ state: 'visible' })
      await page.locator('#ledger-gap-paper').scrollIntoViewIfNeeded()
      return
    }
    if (id === 'ledgerSingleSelected') {
      await page.locator('.account-row').filter({ hasText: 'E-001' }).click()
      await page.locator('.ledger-preview-list article').waitFor({ state: 'visible' })
      await page.locator('.ledger-selection-preview').scrollIntoViewIfNeeded()
      return
    }
    await page.locator('.account-row').filter({ hasText: 'E-001' }).click()
    await page.locator('.account-row').filter({ hasText: 'E-002' }).click()
    await page.locator('.ledger-compare-button').click()
    await page.locator('.ledger-preview-note').waitFor({ state: 'visible' })
    await page.locator('.ledger-selection-preview').scrollIntoViewIfNeeded()
    return
  }
  if (id === 'ledgerAuditedUnlock') {
    await enterFreshToday()
    await page.locator('.main-nav button:has-text("账房")').click()
    await page.locator('.ledger-head-actions button').filter({ hasText: '细查旧册' }).click()
    await page.waitForFunction(() => document.querySelector('.app-shell')?.getAttribute('data-period') === '午')
    await page.locator('.account-row').filter({ hasText: 'E-002' }).scrollIntoViewIfNeeded()
    return
  }
  if (id === 'intelPinSelected') {
    await openIntelligenceFixture()
    const pins = page.locator('.intelligence-drawer .clue-card .clue-source')
    await pins.first().focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Home')
    return
  }
  if (id === 'intelDocumentSelected' || id === 'intelDocumentReturned') {
    await openIntelligenceFixture()
    await activateSource(page.locator('.intelligence-drawer .clue-card .clue-source').first(), id, '.intelligence-drawer .drawer-scroll')
    await page.locator('#document-panel[data-doc-mode="compare"]').waitFor({ state: 'visible' })
    await page.locator('#document-panel .compare-row').first().scrollIntoViewIfNeeded()
    if (id === 'intelDocumentReturned') {
      await clickReturn('.document-return-slip')
      await waitForReturn(id, '.intelligence-drawer .drawer-scroll')
    }
    return
  }
  if (id === 'intelLedgerSelected' || id === 'intelLedgerReturned') {
    await openIntelligenceFixture()
    await page.locator('.knowledge-legend button').filter({ hasText: '已核实' }).click()
    await page.locator('.fact-row').last().waitFor({ state: 'visible' })
    await activateSource(page.locator('.fact-row .clue-source').last(), id, '.intelligence-drawer .drawer-scroll')
    await page.locator('.ledger-section').waitFor({ state: 'visible' })
    await page.locator('.account-row[aria-pressed="true"]').scrollIntoViewIfNeeded()
    if (id === 'intelLedgerReturned') {
      await clickReturn('.return-chip')
      await waitForReturn(id, '.intelligence-drawer .drawer-scroll')
    }
    return
  }
  if (id === 'intelRiverSelected' || id === 'intelRiverReturned') {
    await openIntelligenceFixture('day10-night')
    const pin = page.locator('.clue-card').filter({ hasText: 'C-5' }).locator('.clue-source')
    await activateSource(pin, id, '.intelligence-drawer .drawer-scroll')
    await page.locator('.hotspot-seep').waitFor({ state: 'visible' })
    if (id === 'intelRiverReturned') {
      await clickReturn('.return-chip')
      await waitForReturn(id, '.intelligence-drawer .drawer-scroll')
    }
    return
  }
  if (id.startsWith('intelFilter')) {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.nav-intel').click()
    const filter = { intelFilterDoubt: '存疑', intelFilterVerified: '已核实', intelFilterHearsay: '听说', intelFilterSpeculation: '推测' }[id]
    const heading = { intelFilterDoubt: '你亲手记下的疑点', intelFilterVerified: '公开事实', intelFilterHearsay: '转述与传闻', intelFilterSpeculation: '单独记下的推测' }[id]
    await page.locator('.knowledge-legend button').filter({ hasText: filter }).click()
    await page.locator('.intelligence-records').filter({ hasText: heading }).waitFor({ state: 'visible' })
    await page.locator('.intelligence-records').last().scrollIntoViewIfNeeded()
    return
  }
  if (id.startsWith('plan')) {
    await enterFreshToday()
    await page.locator('.hotspot-seal').click()
    await page.locator('.plan-drawer').waitFor({ state: 'visible' })
    if (id === 'planCoordinator') {
      await page.locator('.choice-list button').filter({ hasText: '林绍棠' }).click()
      await page.locator('.guarantee-check').click()
      await page.locator('.plan-drawer .inline-warning').waitFor({ state: 'visible' })
      await page.locator('.plan-drawer .plan-ticket').filter({ hasText: '林绍棠' }).waitFor({ state: 'visible' })
      await page.locator('.plan-drawer .rb-why-not').filter({ hasText: '条件尚未补足' }).waitFor({ state: 'visible' })
      await page.locator('.plan-drawer .inline-warning').scrollIntoViewIfNeeded()
    }
    if (id === 'planReady') {
      await page.locator('.guarantee-check').click()
      await page.locator('.plan-ticket-status.ready').waitFor({ state: 'visible' })
      await page.locator('.plan-ticket').scrollIntoViewIfNeeded()
    }
    if (id === 'planRisk') {
      await page.locator('.plan-fields select').selectOption({ label: '仅工头监作 · 暂无会勘' })
      await page.locator('.guarantee-check').click()
      await page.locator('.plan-entitlement .pw-risk-strip').waitFor({ state: 'visible' })
      await page.locator('.plan-entitlement .pw-risk-strip').scrollIntoViewIfNeeded()
    }
    return
  }
  if (id.startsWith('affairs')) {
    await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
    await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
    if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
    await page.locator('.main-nav button:has-text("事务")').click()
    if (['affairsStagePast', 'affairsStageFuture', 'affairsCheckpoint', 'affairsClockEmpty', 'affairsClockHandled', 'affairsClockPending'].includes(id)) {
      await page.locator('#affairs-tab-tasks').click()
      if (id === 'affairsStagePast') {
        await page.locator('.stage-node').first().click()
        await page.locator('.stage-inspector').filter({ hasText: '已经走过' }).waitFor({ state: 'visible' })
        await page.locator('.stage-inspector').scrollIntoViewIfNeeded()
      }
      if (id === 'affairsStageFuture') {
        await page.locator('.stage-node').last().click()
        await page.locator('.stage-inspector').filter({ hasText: '尚未到此' }).waitFor({ state: 'visible' })
        await page.locator('.stage-inspector').scrollIntoViewIfNeeded()
      }
      if (id === 'affairsCheckpoint') {
        await page.locator('.task-checkpoint').click()
        await page.locator('.task-checkpoint-detail').waitFor({ state: 'visible' })
        await page.locator('.task-checkpoint-detail').scrollIntoViewIfNeeded()
      }
      const clockDay = { affairsClockEmpty: 1, affairsClockHandled: 2, affairsClockPending: 8 }[id]
      if (clockDay) {
        await page.getByRole('button', { name: new RegExp(`查验第${clockDay}日`) }).click()
        await page.locator('.world-day-inspector').filter({ hasText: `第${clockDay}日` }).waitFor({ state: 'visible' })
        await page.locator('.world-day-inspector').scrollIntoViewIfNeeded()
      }
      return
    }
    if (id === 'affairsTasks') {
      await page.locator('#affairs-tab-tasks').click()
      return
    }
    if (id.startsWith('affairsToken')) {
      await page.locator('#affairs-tab-tokens').click()
      if (id === 'affairsTokenBack') {
        await page.locator('[aria-label="查验以工代赈牌式"]').click()
        await page.locator('.policy-flip-button').click()
      }
      if (id === 'affairsTokenCompare') {
        await page.locator('[aria-label="查验以工代赈牌式"]').click()
        await page.locator('.policy-inspector-actions .primary-button').click()
        await page.locator('[aria-label="查验清丈牌式"]').click()
        await page.locator('.policy-inspector-actions .primary-button').click()
        await page.locator('.policy-comparison').scrollIntoViewIfNeeded()
      }
      return
    }
    await page.locator('#affairs-tab-offices').click()
    const office = { affairsOffices: '工', affairsOfficePersonnel: '吏', affairsOfficeRevenue: '户', affairsOfficeRites: '礼', affairsOfficeWar: '兵', affairsOfficeJustice: '刑' }[id]
    await page.locator(`#office-tab-${office}`).click()
    return
  }
  if (id === 'saveImport' || id === 'saveImportDuplicate') {
    await openSavePanel()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('.save-folio-act:has-text("导出便携存档")').click(),
    ])
    const portablePath = await download.path()
    if (await page.locator('[aria-label="关闭提示"]').count()) await page.locator('[aria-label="关闭提示"]').click()
    await page.locator('.save-folio-import input[type="file"]').setInputFiles(portablePath)
    await page.locator('.save-folio-import-preview').waitFor({ state: 'visible' })
    if (id === 'saveImportDuplicate') {
      await page.locator('.save-folio-import-preview button:has-text("确认导入")').click()
      await page.locator('.save-folio-import [role="alert"]').waitFor({ state: 'visible' })
    }
    return
  }
  if (id === 'saveDelete') {
    await openSavePanel()
    const worldId = await page.evaluate(async () => {
      const { IndexedDbSaveRepository } = await import('/src/persistence/indexeddb-save-repository.ts')
      const repository = new IndexedDbSaveRepository()
      const id = `text-zoom-delete-${Date.now()}`
      const genesis = { kind: 'genesis', seq: 0 }
      const packageChain = {
        packageKind: 'full', worldId: id, schemaVersion: 1,
        streamRange: { fromExclusive: genesis, toInclusive: genesis },
        events: [],
        snapshot: { schemaVersion: 1, worldId: id, streamHead: genesis, checkpointAt: { day: 1, period: '晨' }, materialized: {} },
        checksum: `sha256:${'a'.repeat(64)}`,
      }
      const result = await repository.importWorld({ worldId: id, packageChain, streamHead: genesis, savedAt: new Date().toISOString() })
      repository.close()
      if (result.status !== 'success') throw new Error(`删除夹具导入失败：${result.status}`)
      return id
    })
    const row = page.locator('.save-folio-world').filter({ hasText: worldId.slice(-8) })
    await page.locator('.save-folio-library-head button:has-text("刷新列表")').click()
    await row.waitFor({ state: 'visible' })
    await row.locator('button:has-text("删除档案")').click()
    return
  }
  if (id.startsWith('readPrefs')) {
    await enterFreshToday()
    await page.locator('.read-seal').click()
    if (id === 'readPrefsLarge' || id === 'readPrefsXLarge') {
      const label = id === 'readPrefsLarge' ? '大' : '特大'
      await page.locator('.read-prefs-group').filter({ hasText: '字号' }).getByRole('button', { name: label, exact: true }).click()
    }
    if (id === 'readPrefsDenseMuted') {
      await page.locator('.read-prefs-group').filter({ hasText: '墨色' }).getByRole('button', { name: '浓墨', exact: true }).click()
      await page.locator('.read-mute').click()
      await page.locator('.read-volume').focus()
      await page.keyboard.press('End')
    }
    return
  }
  if (id === 'desk') {
    await enterFreshToday()
    await page.locator('.desk-tab').click()
    return
  }
  if (['narrationArchive', 'narrationDraft', 'narrationInk', 'narrationSettled', 'narrationQuiet'].includes(id)) {
    await enterFreshToday()
    await page.locator('.desk-tab').click()
    await page.locator('.desk-drawer .official-letter.is-narration').click()
    await page.locator('.narrator-switch').click()
    await page.locator('[aria-label="模型钥匙"]').fill('synthetic-test-only')
    await page.locator('.narrator-mini:has-text("收好")').click()
    await page.locator('.narration-await').waitFor({ state: 'visible' })
    if (id === 'narrationQuiet') await installNarrativeFailure()
    else await installNarrativeMock(!['narrationInk', 'narrationSettled'].includes(id))
    await page.locator('.narration-await').click()
    return
  }
  if (id === 'narration') {
    await enterFreshToday()
    await page.locator('.desk-tab').click()
    await page.locator('.desk-drawer .official-letter.is-narration').click()
    return
  }
  if (id === 'signing') {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await enterFreshToday()
    await page.locator('.hotspot-seal').click()
    await page.locator('.guarantee-check').click()
    await page.locator('button:has-text("签押，发起抢护")').click()
    return
  }
  await page.goto(smokeFixtureUrl('day8'), { waitUntil: 'domcontentloaded' })
  await page.locator('.world-card, .scene-panel').first().waitFor({ state: 'visible' })
  if (id === 'world') return
  if (await page.locator('.world-card').count()) await page.locator('.world-later').click()
  if (id === 'personQuestions' || id === 'personHistory') {
    await page.locator('.main-nav button:has-text("人情")').click()
    await page.locator('.person-card:not(.depth-闻名)').first().click()
    await page.locator(`#person-tab-${id === 'personQuestions' ? 'questions' : 'history'}`).click()
    return
  }
  if (id.startsWith('people')) {
    await page.locator('.main-nav button:has-text("人情")').click()
    const view = { peopleNetwork: 'network', peopleCollection: 'collection', peopleGrowth: 'growth' }[id]
    if (view) await page.locator(`#people-tab-${view}`).click()
    return
  }
  if (id === 'lifeHome' || id === 'lifeStreet') {
    await page.locator('.main-nav button:has-text("生活")').click()
    await page.locator(`#life-tab-${id === 'lifeHome' ? 'home' : 'street'}`).click()
    return
  }
  if (id === 'ledgerMaterial' || id === 'ledgerCompare') {
    await page.locator('.main-nav button:has-text("账房")').click()
    await page.locator('.ledger-folio-tabs').getByRole('tab', { name: id === 'ledgerMaterial' ? '料账' : '并置', exact: true }).click()
    return
  }
  if (id === 'compare' || id === 'dossier' || id === 'reading') {
    await page.locator('.main-nav button:has-text("案卷")').click()
    await page.locator(`#document-tab-${id}`).click()
    return
  }
  if (id === 'profile') {
    await page.locator('.nav-profile').click()
    return
  }
  if (id === 'parley' || id === 'parleyAnswer' || id === 'parleyGreeted') {
    await page.locator('.main-nav button:has-text("今日")').click()
    await page.locator('.presence-card').first().click()
    if (id === 'parleyAnswer') await page.locator('.parley-question > button').first().click()
    if (id === 'parleyGreeted') await page.locator('.parley-greet-btn').click()
    return
  }
  if (id === 'causality' || id === 'brief') {
    await page.locator('.main-nav button:has-text("事务")').click()
    if (id === 'causality') await page.locator('.outcome-causal-link').click()
    if (id === 'brief') await page.locator('button:has-text("拟详文")').click()
    return
  }
  await page.locator('.main-nav button:has-text("今日")').click()
  await page.locator('.scene-atlas-button').click()
  if (id === 'city') await page.locator('#atlas-tab-city').click()
  if (id === 'journey' || id === 'arrival') await page.locator('.atlas-node-inspector .primary-button').click()
  if (id === 'arrival') await page.locator('.journey-preview-button').click()
  if (['ferry', 'station', 'town', 'manor'].includes(id)) {
    await page.locator(`[data-node-id="${id}"]`).click()
    await page.locator('.atlas-node-inspector .primary-button').click()
  }
}

async function closeFeatureSurface(id) {
  if (id === 'intelPinSelected' || id === 'intelDocumentReturned' || id === 'intelLedgerReturned' || id === 'intelRiverReturned') await page.locator('.intelligence-drawer .drawer-header .icon-button').click()
  if (id === 'intelDocumentSelected') await page.locator('.document-close').click()
  if (id.startsWith('intelFilter')) await page.locator('.intelligence-drawer .drawer-header .icon-button').click()
  if (id.startsWith('plan')) await page.locator('.plan-drawer .drawer-header .icon-button').click()
  if (id === 'saveImport') await page.locator('.save-folio-import-preview button:has-text("取消")').click()
  if (id === 'saveImportDuplicate') await page.locator('.save-folio-import button:has-text("关闭")').click()
  if (id === 'saveDelete') await page.locator('.save-folio-delete-actions button:has-text("取消")').click()
  if (['saveImport', 'saveImportDuplicate', 'saveDelete'].includes(id)) await page.locator('.start-button').click()
  if (id.startsWith('readPrefs')) await page.locator('[aria-label="收起阅览偏好"]').click()
  if (id === 'parley' || id === 'parleyAnswer' || id === 'parleyGreeted') await page.locator('.parley-head .icon-button').click()
  if (id === 'personQuestions' || id === 'personHistory') await page.locator('.side-drawer .drawer-header .icon-button').click()
  if (id === 'world') await page.locator('.world-later').click()
  if (id === 'causality') await page.locator('[aria-label="收起因果纸"]').click()
  if (id === 'brief') await page.locator('[aria-label="收起文书拟稿"]').click()
  if (id === 'briefGloss' || id === 'briefPetition') await page.locator('[aria-label="收起文书拟稿"]').click()
  if (id === 'profileWealth') await page.locator('[aria-label="合上履历"]').click()
  if (id === 'profileRepute') await page.locator('[aria-label="合上履历"]').click()
  if (id === 'atlasFolded' || id === 'atlasUnknownEmpty') await page.locator('[aria-label="收起舆图"]').click()
  if (id === 'ferryTicketEmpty') await page.locator('[aria-label="收起地点场景"]').click()
  if (id === 'settlementSoilPlanned') await page.locator('[aria-label="收起镇庄场景"]').click()
  if (id === 'settlementMarketUnlocked') await page.locator('[aria-label="收起镇庄场景"]').click()
  if (id === 'compare' || id === 'dossier' || id === 'reading') await page.locator('.document-close').click()
  if (id === 'desk') await page.locator('[aria-label="关闭今日案头"]').click()
  if (['narrationArchive', 'narrationDraft', 'narrationInk', 'narrationQuiet'].includes(id)) {
    await releaseNarrativeMock()
    if (await page.locator('.world-later').count()) await page.locator('.world-later').click()
    else {
      await page.keyboard.press('Escape')
      await page.locator('.narration-card').waitFor({ state: 'hidden' })
    }
  }
  if (id === 'narrationSettled') await page.locator('.world-later').click()
  if (id === 'narration') await page.locator('.narration-card [aria-label="回案头"]').click()
  if (id === 'profile') await page.locator('[aria-label="合上履历"]').click()
  if (id === 'atlasRouteSelected' || id === 'atlasJourneyFerry' || id === 'cityStreetTea') await page.locator('[aria-label="收起舆图"]').click()
  if (id === 'settlementTombsRecorded') await page.locator('[aria-label="收起镇庄场景"]').click()
  if (id === 'signing') {
    await page.locator('.task-board').waitFor({ state: 'visible' })
    await page.emulateMedia({ reducedMotion: 'reduce' })
  }
  if (['atlas', 'arrival', 'city', 'journey'].includes(id)) await page.locator('[aria-label="收起舆图"]').click()
  if (id === 'ferry' || id === 'station') await page.locator('[aria-label="收起地点场景"]').click()
  if (id === 'town' || id === 'manor') await page.locator('[aria-label="收起镇庄场景"]').click()
}

try {
  for (const width of [720, 512]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => {
      localStorage.clear()
      return new Promise(resolve => {
        const request = indexedDB.deleteDatabase('guanyuan-world-saves')
        request.onsuccess = request.onerror = request.onblocked = () => resolve(true)
      })
    })
    await page.reload({ waitUntil: 'domcontentloaded' })

    for (const [id, label] of scoped(surfaces)) {
      if (id === 'today') {
        await page.locator('.goal-card').first().click()
        await page.locator('button:has-text("以此立志，进入第一日")').click()
      } else if (!['prologue', 'today', 'cases'].includes(id)) {
        const navLabel = { affairs: '事务', people: '人情', ledger: '账房', life: '生活' }[id]
        await page.locator(`.main-nav button:has-text("${navLabel}")`).click()
        await page.locator(`.main-nav button:has-text("${navLabel}")[aria-current="page"]`).waitFor({ state: 'visible' })
      } else if (id === 'cases') {
        await page.locator('.main-nav button:has-text("案卷")').click()
      }
      await inspect(width, id, label)
      if (id === 'cases') await page.locator('.document-close').click()
    }

    for (const [id, label, rootSelector, readySelector] of scoped(overlaySurfaces)) {
      await openOverlay(id)
      await inspect(width, id, label, rootSelector, readySelector)
      await closeOverlay(id)
    }
    for (const [id, label, rootSelector, readySelector] of scoped(featureSurfaces)) {
      await openFeatureSurface(id)
      await inspect(width, id, label, rootSelector, readySelector)
      await closeFeatureSurface(id)
    }
    for (const [id, label, rootSelector, readySelector] of scoped(stateSurfaces)) {
      await openStateSurface(id)
      await inspect(width, id, label, rootSelector, readySelector)
      await closeStateSurface(id)
    }
  }
} catch (error) {
  check('200% 浏览器契约执行完成', false, error.message)
}

await browser.close()
const passed = results.filter(result => result.ok).length
const expected = (scoped(surfaces).length + scoped(overlaySurfaces).length + scoped(featureSurfaces).length + scoped(stateSurfaces).length) * 2
console.log(`Text zoom contracts ${passed}/${expected}${passed === expected && results.length === expected ? ' PASS' : ' FAIL'}`)
if (passed !== expected || results.length !== expected) process.exit(1)
