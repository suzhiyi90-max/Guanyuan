/**
 * P7b 开局读取／建立失败的用户文案。
 *
 * 原始 reason 只保留在 data-opening-reason 供诊断；这里不把内部码或异常原文当作用户标题。
 * 读取失败与建立失败的事实边界不同：只有明确发生在 Owner／预约／写入之前的拒绝才可说“未写入”，
 * 其余建立失败一律按“可能已有部分事实，继续同一预约”处理，不承诺零写入。
 */

export type OpeningFailureOperation = 'read' | 'create'

export interface OpeningFailureReading {
  readonly title: string
  readonly detail: string
  /** 是否能确认尚未产生本世界事实；未知失败为 false。 */
  readonly confirmedNoWrite: boolean
  /** 已有／可能已有预约或部分事实时，引导继续同一卷而非重开。 */
  readonly continueReservation: boolean
}

interface OpeningTerm {
  readonly title: string
  readonly detail: string
  readonly confirmedNoWrite?: true
  readonly continueReservation?: true
}

const STORAGE_READ: OpeningTerm = {
  title: '本地账本暂时无法读取',
  detail: '浏览器存储或本地运行时暂时不可用。请先确认存储空间与浏览器权限，再重新检阅；当前没有改写或删除任何旧卷。',
}

const RESERVATION_READ: OpeningTerm = {
  title: '世界预约暂时无法读取',
  detail: '浏览器存储或本地运行时暂时不可用。请先重新检阅，确认是否已有同一世界的预约；当前没有删除或改写旧卷。',
  continueReservation: true,
}

const RESERVATION_WRITE: OpeningTerm = {
  title: '世界预约未能确认保存',
  detail: '浏览器存储可能不可用，或写入后未能读回。请先重新检阅确认是否已有预约；在确认前不要反复建立或清理存储，是否已有世界事实以账本为准。',
  continueReservation: true,
}

const OWNER_CHANGED_AFTER: OpeningTerm = {
  title: '本机玩家身份在开局过程中发生变化',
  detail: '为避免把已有世界或玩家写给另一个 Owner，本次已停止继续提交。请重新检阅同一预约与当前身份，不要清理或替换旧身份。',
  continueReservation: true,
}

const LEDGER_INTEGRITY: OpeningTerm = {
  title: '这一卷未能完整检阅',
  detail: '预约、玩家绑定与账本回放没有通过一致性核对。请保留本机数据并重新检阅；不要删除存储或另开一卷，已有事实不会被自动修补。',
  continueReservation: true,
}

const OWNER_UNAVAILABLE: OpeningTerm = {
  title: '本地玩家身份暂时不可用',
  detail: '未能读取本机 Owner 身份。请检查浏览器存储权限后重试；这里不会自动替换身份，也不会改写旧卷。',
  confirmedNoWrite: true,
}

const OPENING_FAILURES: Readonly<Record<string, OpeningTerm>> = Object.freeze({
  'local-owner-identity-disabled': {
    title: '本地 Owner 能力未启用',
    detail: '此构建未开放本机匿名 Owner 身份，不能建立或检阅正式卷；现有数据未被改写。请使用显式启用该能力的审阅包。',
    confirmedNoWrite: true,
  },
  'local-owner-identity-unavailable': OWNER_UNAVAILABLE,
  'local-owner-identity-storage-error': OWNER_UNAVAILABLE,
  'owner-identity-storage-unavailable': OWNER_UNAVAILABLE,
  'owner-identity-storage-read-failed': OWNER_UNAVAILABLE,
  'owner-identity-storage-write-failed': {
    title: '本地 Owner 身份未能保存',
    detail: '浏览器拒绝或中断了身份写入。请检查存储空间与权限后重试；未确认的身份不会被当作已有玩家，也不会创建世界事实。',
    confirmedNoWrite: true,
  },
  'owner-identity-write-not-confirmed': {
    title: '本地 Owner 身份尚未确认保存',
    detail: '身份写入后未能读回一致结果。请重新检阅本地状态，不要清理存储；世界是否已开始须以同一预约和账本为准。',
    continueReservation: true,
  },
  'owner-identity-format-invalid': {
    title: '本地 Owner 身份需要人工核对',
    detail: '已有身份记录格式不合法，系统不会自动覆盖。请保留浏览器数据并联系审阅负责人。',
    confirmedNoWrite: true,
  },
  'owner-identity-storage-corrupt': {
    title: '本地 Owner 身份需要人工核对',
    detail: '已有身份记录无法读取，系统不会自动覆盖或新建替换。请保留浏览器数据并联系审阅负责人处理。',
    confirmedNoWrite: true,
  },
  'local-owner-identity-lock-unavailable': {
    title: '无法取得本机初始化锁',
    detail: '另一个页面可能正在初始化，或浏览器不支持本地锁。请关闭重复打开的正式卷页面后重试；已有数据未被改写。',
  },
  'owner-identity-lock-unavailable': {
    title: '无法取得本机初始化锁',
    detail: '另一个页面可能正在初始化，或浏览器不支持本地锁。请关闭重复打开的正式卷页面后重试；已有数据未被改写。',
    confirmedNoWrite: true,
  },
  'owner-identity-crypto-unavailable': {
    title: '浏览器缺少必要的随机数能力',
    detail: '为保证请求编号与身份不重复，本次在写入前停止。请改用支持 Web Crypto 的现代浏览器。',
    confirmedNoWrite: true,
  },
  'p7b-opening-storage-error': STORAGE_READ,
  'p7b-opening-ledger-missing': {
    title: '本卷账本暂时没有读到',
    detail: '预约仍在，但账本尚未成功载入。请重新检阅；系统不会据此重建、补写或删除旧卷。',
    continueReservation: true,
  },
  'p7b-opening-receipt-unavailable': {
    title: '开局结果尚不能读回',
    detail: '建立或写入可能已经完成，但回执暂时无法读取。请重新检阅同一预约，勿重复建立或改换身份来源。',
    continueReservation: true,
  },
  'p7b-opening-reservation-mismatch': LEDGER_INTEGRITY,
  'p7b-opening-binding-mismatch': LEDGER_INTEGRITY,
  'p7b-opening-start-time-mismatch': LEDGER_INTEGRITY,
  'p7b-opening-genesis-events-missing': LEDGER_INTEGRITY,
  'p7b-opening-world-mismatch': LEDGER_INTEGRITY,
  'p7b-opening-player-genesis-mismatch': LEDGER_INTEGRITY,
  'p7b-opening-projection-mismatch': LEDGER_INTEGRITY,
  'p7b-opening-name-empty': {
    title: '还未填写玩家姓名',
    detail: '写下姓名后再建立正式卷；此刻尚未写入 Owner、预约或世界事件。',
    confirmedNoWrite: true,
  },
  'genesis-player-name-empty': {
    title: '还未填写玩家姓名',
    detail: '请回到开局纸补写姓名；本次没有新增玩家事实。',
    confirmedNoWrite: true,
  },
  'p7b-preview-player-source-invalid': {
    title: '所选预览玩家已不可用',
    detail: '该来源可能已损坏、不再唯一或未通过校验。请重新选择可用来源；本次在正式写入前拒绝，未创建 Owner、预约或世界事件。',
    confirmedNoWrite: true,
  },
  'preview-import-source-invalid': {
    title: '所选预览玩家已不可用',
    detail: '请返回预览卷核对唯一玩家角色后重选；本次没有写入正式世界。',
    confirmedNoWrite: true,
  },
  'owner-player-startup-identity-unavailable': OWNER_UNAVAILABLE,
  'owner-player-startup-request-context-unavailable': {
    title: '无法生成本次开局请求编号',
    detail: '浏览器缺少必要的随机数能力，尚未受理开局写入。请更换支持完整 Web Crypto 的浏览器后重试。',
    confirmedNoWrite: true,
  },
  'owner-player-startup-request-id-empty': {
    title: '开局请求编号为空',
    detail: '为避免重复建立，本次请求在写入前停止，未产生世界事实。',
    confirmedNoWrite: true,
  },
  'owner-player-startup-reservation-read-failed': RESERVATION_READ,
  'owner-player-startup-reservation-failed': RESERVATION_WRITE,
  'owner-player-startup-reservation-unavailable': {
    title: '本机世界预约暂时不可用',
    detail: '请重新检阅后再继续；系统不会绕过预约另开一卷。',
  },
  'owner-player-startup-reservation-owner-mismatch': LEDGER_INTEGRITY,
  'owner-player-startup-owner-changed-before-initialization': LEDGER_INTEGRITY,
  'owner-player-startup-owner-changed-after-initialization': OWNER_CHANGED_AFTER,
  'owner-player-startup-reservation-recheck-failed': RESERVATION_READ,
  'owner-player-startup-reservation-changed-during-initialization': {
    title: '这一卷已在另一页面发生变化',
    detail: '本次没有继续覆盖预约。请重新检阅最新状态，再按同一世界继续；不要另开一卷。',
    continueReservation: true,
  },
  'owner-player-startup-world-adapter-unavailable': {
    title: '正式世界暂时无法接入',
    detail: '请重新检阅后再继续；若初始化已开始，应复用同一预约，不重复建世界。',
    continueReservation: true,
  },
  'owner-player-startup-world-initialization-failed': {
    title: '世界初始化未能完成',
    detail: '可能已有部分创世事实入卷。请重新检阅并继续同一预约；系统不会回滚、删除或另建一卷。',
    continueReservation: true,
  },
  'owner-player-startup-initializer-world-mismatch': LEDGER_INTEGRITY,
  'owner-player-startup-world-initialization-rejected:world-already-initialized-with-different-descriptor': {
    title: '旧卷与当前开局参数不一致',
    detail: '已有世界的创世参数不能被当前表单覆盖。请保留旧卷并重新检阅，不原地改写 genesis。',
    continueReservation: true,
  },
  'owner-player-startup-world-initialization-rejected:world-stream-exists-without-bootstrap': LEDGER_INTEGRITY,
  'owner-player-startup-genesis-execution-failed': {
    title: '玩家履历未能完成写入',
    detail: '请继续同一预约并先重新检阅；已入卷的创世或玩家事实会保留，不会重复导入或自动回滚。',
    continueReservation: true,
  },
  'owner-player-startup-genesis-rejected:genesis-existing-event-invalid': LEDGER_INTEGRITY,
  'owner-player-startup-genesis-rejected:genesis-checkpoint-event-mismatch': LEDGER_INTEGRITY,
  'owner-player-startup-genesis-rejected:genesis-world-not-initialized': {
    title: '世界创世尚未完成',
    detail: '请继续完成同一预约的世界初始化，不要改换身份来源或另开一卷。',
    continueReservation: true,
  },
  'owner-player-startup-genesis-rejected:genesis-player-name-empty': {
    title: '还未填写玩家姓名',
    detail: '请补写姓名后继续；已保留本卷此前事实。',
    continueReservation: true,
  },
  'owner-player-startup-genesis-rejected:genesis-finalized-binding-unreadable': {
    title: '玩家绑定暂时无法读回',
    detail: '玩家事件可能已经入卷。请重新检阅同一预约，系统不会重复建人或更换来源。',
    continueReservation: true,
  },
  'owner-player-startup-genesis-binding-mismatch': LEDGER_INTEGRITY,
  'owner-player-startup-boundary-resolution-failed': {
    title: '玩家身份边界暂时无法确认',
    detail: '请重新检阅后继续同一预约；不会把预览 NPC 或其他人物替代为玩家。',
    continueReservation: true,
  },
  'owner-player-startup-player-boundary-unavailable': {
    title: '正式玩家绑定尚未完成',
    detail: '请继续同一预约完成绑定，不更换人物，也不导入预览整包状态。',
    continueReservation: true,
  },
  'owner-player-startup-owner-changed-before-publication': LEDGER_INTEGRITY,
})

function normalizeReason(reason: string): string {
  const trimmed = reason.trim()
  const initialization = /^(owner-player-startup-world-initialization-(?:partial|rejected)):(.+)$/.exec(trimmed)
  if (initialization) {
    const nested = OPENING_FAILURES[trimmed]
    if (nested) return trimmed
    if (initialization[1].endsWith('partial')) return 'owner-player-startup-world-initialization-failed'
    if (initialization[2].startsWith('world-person-provenance-conflict:')) return 'p7b-opening-player-genesis-mismatch'
    return 'owner-player-startup-world-initialization-failed'
  }
  const genesis = /^owner-player-startup-genesis-rejected:(.+)$/.exec(trimmed)
  if (genesis) return `owner-player-startup-genesis-rejected:${genesis[1]}`
  return trimmed
}

export function readOpeningFailure(reason: string, operation: OpeningFailureOperation): OpeningFailureReading {
  const key = normalizeReason(reason)
  const term = OPENING_FAILURES[key]
  if (term) {
    return Object.freeze({
      title: term.title,
      detail: term.detail,
      confirmedNoWrite: term.confirmedNoWrite === true,
      continueReservation: term.continueReservation === true || operation === 'create' && term.confirmedNoWrite !== true,
    })
  }
  return Object.freeze({
    title: operation === 'read' ? '正式开局卷未能检阅' : '正式开局卷未能建立',
    detail: operation === 'read'
      ? '本地数据未能完成读取或一致性核对。请重新检阅；当前没有改写或删除任何旧卷，也不会自动修补账本。'
      : '本次开局没有完成。请重新检阅同一预约后再继续，勿重复建立、删除存储或改换身份来源；系统不会自动回滚已入卷事实。',
    confirmedNoWrite: false,
    continueReservation: operation === 'create',
  })
}
