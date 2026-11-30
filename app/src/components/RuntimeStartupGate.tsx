import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, BookOpen, LoaderCircle, Plus, RefreshCw, ScrollText, Trash2, X } from 'lucide-react'
import type { RuntimeStartupView } from '../persistence/runtime-startup-types'
import type { SaveRepositoryResult, SaveWorldSummary } from '../persistence/save-repository'

function issueLabel(issue: string): string {
  const labels: Record<string, string> = {
    'save-repository-unavailable': '本机存档仓库不可用。请检查浏览器是否允许本地存储。',
    'save-repository-storage-error': '读取本机存档时发生存储错误。原存档未被改写。',
    'save-repository-record-corrupt': '存档索引或存档包记录损坏。为保护人生记录，系统没有将它当作空档。',
    'runtime-restore-package-invalid': '存档链校验未通过。原存档保持不动。',
    'runtime-restore-replay-failed': '事件重放失败，无法安全恢复这段人生。',
    'runtime-restore-schema-mismatch': '该存档版本与当前运行时不兼容，未执行自动迁移。',
  }
  return labels[issue] ?? `启动恢复未完成（${issue}）。原存档保持不动。`
}

function formatCheckedAt(value: string | undefined): string {
  if (!value) return '尚未记录'
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : value
}

type DeleteResult = { readonly status: 'success'; readonly deleted: boolean } | { readonly status: 'rejected'; readonly issue: string }

export function RuntimeStartupGate({ startup, onSelect, onRetry, onStartFresh, onListWorlds, onDeleteWorld }: {
  startup: RuntimeStartupView
  onSelect: (worldId: string) => void | Promise<void>
  onRetry: () => void
  onStartFresh: () => void
  onListWorlds: () => Promise<SaveRepositoryResult<readonly SaveWorldSummary[]>>
  onDeleteWorld: (worldId: string) => Promise<DeleteResult>
}) {
  const [selecting, setSelecting] = useState<string | null>(null)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [worlds, setWorlds] = useState<readonly SaveWorldSummary[]>([])
  const [libraryStatus, setLibraryStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [libraryError, setLibraryError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SaveWorldSummary | null>(null)
  const [deletingWorldId, setDeletingWorldId] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const libraryHeadingRef = useRef<HTMLHeadingElement>(null)
  const deleteTriggerRef = useRef<HTMLButtonElement>(null)

  const refreshWorlds = async () => {
    setLibraryStatus('loading')
    setLibraryError(null)
    try {
      const result = await onListWorlds()
      if (result.status === 'success') {
        setWorlds(result.value)
        setLibraryStatus('ready')
      } else {
        setLibraryStatus('error')
        setLibraryError(`读取本机档案失败：${result.issue}`)
      }
    } catch {
      setLibraryStatus('error')
      setLibraryError('读取本机档案时发生异常。')
    }
  }

  useEffect(() => {
    if (libraryOpen) void refreshWorlds()
  }, [libraryOpen])

  useEffect(() => {
    if (libraryOpen) libraryHeadingRef.current?.focus({ preventScroll: true })
  }, [libraryOpen])

  const chooseWorld = async (worldId: string) => {
    if (selecting !== null) return
    setSelecting(worldId)
    try {
      await onSelect(worldId)
    } finally {
      setSelecting(null)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget || deletingWorldId) return
    setDeletingWorldId(deleteTarget.worldId)
    setDeleteError(null)
    try {
      const result = await onDeleteWorld(deleteTarget.worldId)
      if (result.status === 'success') {
        setDeleteTarget(null)
        if (!result.deleted) setDeleteError('档案已不存在，目录已重新核对。')
        await refreshWorlds()
      } else {
        setDeleteError(`删除未完成：${result.issue}`)
      }
    } catch {
      setDeleteError('删除过程发生异常；档案状态未被确认，请刷新目录。')
    } finally {
      setDeletingWorldId(null)
    }
  }

  return (
    <main className="runtime-startup" aria-live="polite">
      <div className="runtime-startup-paper">
        <div className="runtime-startup-mark" aria-hidden="true">观远</div>
        <span className="eyebrow">本机档案 · 启动校验</span>
        {startup.status === 'loading' && (
          <section className="runtime-startup-state">
            <LoaderCircle className="runtime-startup-spinner" size={24} aria-hidden="true" />
            <h1>{startup.retrying ? '正在重检旧卷…' : '正在检阅旧卷'}</h1>
            <p>先核对存档索引、事件账本与校验链。完成前不会开启新案头。</p>
            {startup.lastCheckedAt && <p className="runtime-startup-last-check">上次检阅：{formatCheckedAt(startup.lastCheckedAt)}</p>}
            {startup.retrying && <button type="button" className="runtime-startup-retry" disabled>正在重检旧卷…</button>}
          </section>
        )}
        {startup.status === 'selection-required' && (
          <section className="runtime-startup-state">
            <ScrollText size={24} aria-hidden="true" />
            <h1>案头不止一卷</h1>
            <p>检测到多段人生。请明确选择要接续的存档；系统不会替你挑选。</p>
            <div className="runtime-startup-worlds">
              {startup.worlds.map((world) => {
                const busy = selecting === world.worldId
                return (
                  <button
                    key={world.worldId}
                    type="button"
                    className="runtime-startup-world"
                    disabled={selecting !== null}
                    onClick={() => void chooseWorld(world.worldId)}
                  >
                    <span className="runtime-startup-world-seal"><BookOpen size={17} /></span>
                    <span className="runtime-startup-world-copy">
                      <b>人生档案 · {world.worldId.slice(-8)}</b>
                      <small>{new Date(world.savedAt).toLocaleString()} · {world.packageKind === 'full' ? '完整卷' : '续记卷'} · {world.streamHead.seq} 条事件</small>
                    </span>
                    <span className="runtime-startup-world-action">{busy ? '正在验卷…' : '接续此卷'}</span>
                  </button>
                )
              })}
            </div>
          </section>
        )}
        {startup.status === 'error' && (
          <section className="runtime-startup-state">
            <AlertTriangle size={24} aria-hidden="true" />
            <h1>旧卷暂不能开启</h1>
            <p>{issueLabel(startup.issue)}</p>
            <dl className="runtime-startup-diagnostics">
              <div><dt>上次检阅</dt><dd>{formatCheckedAt(startup.lastCheckedAt)}</dd></div>
              <div><dt>原始 issue</dt><dd><code>{startup.issue}</code></dd></div>
            </dl>
            <div className="runtime-startup-error-actions">
              <button type="button" className="runtime-startup-retry" onClick={onRetry}><RefreshCw size={14} />重新检阅</button>
              <button type="button" className="runtime-startup-secondary" onClick={onStartFresh}><Plus size={14} />不带旧卷新开一局</button>
              <button type="button" className="runtime-startup-secondary" aria-expanded={libraryOpen} aria-controls="runtime-startup-library" onClick={() => setLibraryOpen(value => !value)}><ScrollText size={14} />旧卷清单 / 删除</button>
            </div>
            {libraryOpen && (
              <section id="runtime-startup-library" className="runtime-startup-library" aria-labelledby="runtime-startup-library-title">
                <header>
                  <h2 ref={libraryHeadingRef} id="runtime-startup-library-title" tabIndex={-1}>本机旧卷</h2>
                  <button type="button" className="runtime-startup-library-refresh" onClick={() => void refreshWorlds()} disabled={libraryStatus === 'loading'}><RefreshCw size={13} />刷新</button>
                </header>
                {libraryStatus === 'loading' && <p role="status">正在读取本机档案目录…</p>}
                {libraryStatus === 'error' && <p className="runtime-startup-library-error" role="alert">{libraryError}</p>}
                {libraryStatus === 'ready' && worlds.length === 0 && <p role="status">本机没有可列出的旧卷。损坏索引仍可能需要清理后重试。</p>}
                {libraryStatus === 'ready' && worlds.length > 0 && (
                  <ul className="runtime-startup-world-list">
                    {worlds.map(world => (
                      <li key={world.worldId}>
                        <div><b>人生档案 · {world.worldId.slice(-8)}</b><small>{new Date(world.savedAt).toLocaleString()} · {world.packageKind === 'full' ? '完整卷' : '续记卷'} · {world.streamHead.seq} 条事件</small></div>
                        <button ref={deleteTarget?.worldId === world.worldId ? deleteTriggerRef : undefined} type="button" className="runtime-startup-delete" disabled={deletingWorldId !== null} onClick={() => { setDeleteTarget(world); setDeleteError(null) }}><Trash2 size={13} />{deletingWorldId === world.worldId ? '正在删除…' : '删除'}</button>
                      </li>
                    ))}
                  </ul>
                )}
                {deleteTarget && (
                  <div className="runtime-startup-delete-confirm" role="alert">
                    <p>确认删除「人生档案 · {deleteTarget.worldId.slice(-8)}」？此操作不可撤销，且不会自动迁移或改写其他旧卷。</p>
                    {deleteError && <p className="runtime-startup-library-error">{deleteError}</p>}
                    <div>
                      <button type="button" className="runtime-startup-secondary" disabled={deletingWorldId !== null} onClick={() => { setDeleteTarget(null); setDeleteError(null); requestAnimationFrame(() => deleteTriggerRef.current?.focus()) }}><X size={13} />取消</button>
                      <button type="button" className="runtime-startup-delete-confirm-button" autoFocus disabled={deletingWorldId !== null} onClick={() => void confirmDelete()}><Trash2 size={13} />{deletingWorldId !== null ? '正在删除…' : '确认删除'}</button>
                    </div>
                  </div>
                )}
              </section>
            )}
          </section>
        )}
        <footer>校验通过后才会发布运行时会话 · 不自动读取旧版 v1 底稿 · 不自动迁移或删除旧档</footer>
      </div>
    </main>
  )
}
