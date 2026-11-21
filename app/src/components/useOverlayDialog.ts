import { useEffect, useRef } from 'react'

const focusableSelector = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
let activeOverlayDialogs = 0
let bodyOverflowBeforeOverlay = ''
// FE-177：最新挂载的叠层——旧叠层的焦点持位一旦有更新叠层挂载即停，避免退场/入场重叠期互相抢焦。
let newestDialog: HTMLElement | null = null

export function useOverlayDialog<T extends HTMLElement>(initialFocusSelector?: string) {
  const dialogRef = useRef<T>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (activeOverlayDialogs === 0) bodyOverflowBeforeOverlay = document.body.style.overflow
    activeOverlayDialogs += 1
    newestDialog = dialog
    // FE-140：roving 停靠件 tabIndex=-1 会被浏览器 Tab 跳过，trap 边界须同口径，否则末位不回收。
    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector)).filter(item => item.getClientRects().length > 0 && item.tabIndex >= 0)
    // FE-177：挂载焦点改收敛式持位——焦点在本叠层内连续稳定后才停，对抗退场 cleanup / 双挂载吹焦；
    // 只焦本叠层元素，收敛即停，不跨叠层抢焦。
    let focusRaf = 0
    const focusStart = performance.now()
    let settledSince: number | null = null
    const focusStep = () => {
      // 有更新叠层挂载时旧叠层持位即停，不跨叠层抢焦。
      if (newestDialog !== dialog) return
      const preferred = initialFocusSelector ? dialog.querySelector<HTMLElement>(initialFocusSelector) : null
      // 无来源控件：挂载即交首可焦焦点（保持原模态首焦点/trap 行为）。
      if (!preferred) { (focusable()[0] ?? dialog).focus({ preventScroll: true }); return }
      const ready = Boolean(preferred.getClientRects().length > 0 && !preferred.hasAttribute('disabled'))
      // preventScroll——焦点接管不得滚动内层卷轴，否则与回跳滚动恢复互相推走。
      if (ready) {
        // 有来源控件：以它为收敛目标，被吹掉即补焦，避免停在兜底/被重排吹散。
        if (document.activeElement === preferred) {
          if (settledSince === null) settledSince = performance.now()
          if (performance.now() - settledSince > 150) return
        } else {
          preferred.focus({ preventScroll: true })
          settledSince = null
        }
      } else if (dialog.contains(document.activeElement)) {
        // 无来源控件（如人物档案）：焦点入板即收敛，不覆盖 App 后置焦点。
        if (settledSince === null) settledSince = performance.now()
        if (performance.now() - settledSince > 150) return
      } else if (performance.now() - focusStart > 1200) {
        (focusable()[0] ?? dialog).focus({ preventScroll: true })
        return
      }
      if (performance.now() - focusStart < 2000) focusRaf = requestAnimationFrame(focusStep)
    }
    focusRaf = requestAnimationFrame(focusStep)
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const items = focusable()
      if (items.length === 0) {
        event.preventDefault()
        dialog.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.body.style.overflow = 'hidden'
    dialog.addEventListener('keydown', trapFocus)
    return () => {
      cancelAnimationFrame(focusRaf)
      dialog.removeEventListener('keydown', trapFocus)
      activeOverlayDialogs = Math.max(0, activeOverlayDialogs - 1)
      if (activeOverlayDialogs === 0) {
        document.body.style.overflow = bodyOverflowBeforeOverlay
        // FE-122：若旧叠层退场时已有新叠层接上，焦点交给新叠层，不再回落到背后的触发按钮。
        const nextDialog = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'))
          .find(item => item !== dialog && item.getClientRects().length > 0)
        if (nextDialog) {
          requestAnimationFrame(() => {
            // FE-177：守卫须在抢焦同一帧判定——新叠层已自行确立焦点（来源钉/筛选项）时不再抢焦。
            if (nextDialog.contains(document.activeElement)) return
            const target = Array.from(nextDialog.querySelectorAll<HTMLElement>(focusableSelector)).find(item => item.getClientRects().length > 0) ?? nextDialog
            target.focus({ preventScroll: true })
          })
        } else if (opener?.isConnected) requestAnimationFrame(() => opener.focus({ preventScroll: true }))
      }
    }
  }, [])

  return dialogRef
}
