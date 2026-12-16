import { ChevronLeft, CloudOff, Library, ListMusic, LoaderCircle, Settings, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { startSignIn } from '../lib/auth'
import { cn } from '../lib/cn'
import { useLibrary } from '../store/library'
import { useNav, type Tab } from '../store/nav'
import { useToast } from '../store/toast'

const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'library', label: 'Library', icon: <Library size={24} /> },
  { id: 'playlists', label: 'Playlists', icon: <ListMusic size={24} /> },
  { id: 'settings', label: 'Settings', icon: <Settings size={24} /> },
]

export function TabBar() {
  const tab = useNav((s) => s.tab)
  const setTab = useNav((s) => s.setTab)
  return (
    <nav className="pb-safe flex border-t border-white/5 bg-bg/90 backdrop-blur">
      {TABS.map((t) => (
        <button
          key={t.id}
          onClick={() => setTab(t.id)}
          className={cn(
            'flex flex-1 flex-col items-center gap-0.5 pt-2 text-[10px] font-medium',
            tab === t.id ? 'text-white' : 'text-white/45',
          )}
        >
          {t.icon}
          {t.label}
        </button>
      ))}
    </nav>
  )
}

export function Header({ title, back, right }: { title: string; back?: boolean; right?: ReactNode }) {
  const pop = useNav((s) => s.pop)
  return (
    <header className="pt-safe sticky top-0 z-10 bg-bg/85 backdrop-blur">
      <div className="flex min-h-11 items-center gap-1 px-2">
        {back ? (
          <button aria-label="Back" onClick={pop} className="press p-2">
            <ChevronLeft size={26} />
          </button>
        ) : (
          <div className="w-2" />
        )}
        <h1 className={cn('min-w-0 flex-1 truncate font-bold', back ? 'text-[17px]' : 'text-[28px]')}>{title}</h1>
        {right}
      </div>
    </header>
  )
}

export function StatusBanner() {
  const sync = useLibrary((s) => s.sync)
  const needsReauth = useLibrary((s) => s.needsReauth)
  const account = useLibrary((s) => s.account)
  const syncNow = useLibrary((s) => s.syncNow)

  if (needsReauth || !account) {
    return (
      <button
        onClick={startSignIn}
        className="mx-4 mb-2 flex w-[calc(100%-2rem)] items-center gap-3 rounded-xl bg-amber-500/15 px-3 py-2.5 text-left text-[13px] text-amber-200"
      >
        <TriangleAlert size={18} className="shrink-0" />
        <span className="flex-1">Reconnect Google Drive to sync new songs</span>
        <span className="font-semibold">Connect</span>
      </button>
    )
  }
  if (sync.phase === 'listing' || sync.phase === 'downloading') {
    const label =
      sync.phase === 'listing' ? 'Checking Google Drive…' : `Downloading ${Math.min(sync.done + 1, sync.total)} of ${sync.total}`
    return (
      <div className="mx-4 mb-2 overflow-hidden rounded-xl bg-surface">
        <div className="flex items-center gap-3 px-3 py-2.5 text-[13px] text-white/80">
          <LoaderCircle size={16} className="shrink-0 animate-spin text-accent" />
          <span className="min-w-0 flex-1 truncate">
            {label}
            {sync.current && sync.phase === 'downloading' && <span className="text-white/45"> · {sync.current}</span>}
          </span>
        </div>
        {sync.phase === 'downloading' && sync.total > 0 && (
          <div className="h-0.5 bg-white/5">
            <div className="h-full bg-accent transition-all" style={{ width: `${(sync.done / sync.total) * 100}%` }} />
          </div>
        )}
      </div>
    )
  }
  if (sync.phase === 'error') {
    return (
      <button
        onClick={() => void syncNow()}
        className="mx-4 mb-2 flex w-[calc(100%-2rem)] items-center gap-3 rounded-xl bg-red-500/15 px-3 py-2.5 text-left text-[13px] text-red-200"
      >
        <CloudOff size={18} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">Sync failed: {sync.error}</span>
        <span className="font-semibold">Retry</span>
      </button>
    )
  }
  return null
}

export function Toast() {
  const message = useToast((s) => s.message)
  const key = useToast((s) => s.key)
  if (!message) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center px-4 pt-[max(var(--sat),12px)]">
      <div key={key} className="animate-fade-in mt-2 rounded-full bg-white px-4 py-2 text-[13px] font-medium text-black shadow-lg">
        {message}
      </div>
    </div>
  )
}

export function PlayButtons({ onPlay, onShuffle, disabled }: { onPlay(): void; onShuffle(): void; disabled?: boolean }) {
  return (
    <div className="flex gap-3 px-4 py-3">
      <button
        disabled={disabled}
        onClick={onPlay}
        className="press flex flex-1 items-center justify-center gap-2 rounded-full bg-accent py-3 font-semibold text-black disabled:opacity-40"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
          <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z" />
        </svg>
        Play
      </button>
      <button
        disabled={disabled}
        onClick={onShuffle}
        className="press flex flex-1 items-center justify-center gap-2 rounded-full bg-surface-2 py-3 font-semibold disabled:opacity-40"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m18 14 4 4-4 4M18 2l4 4-4 4" />
          <path d="M2 18h1.97a4 4 0 0 0 3.3-1.7l5.45-8.6a4 4 0 0 1 3.3-1.7H22M2 6h1.97a4 4 0 0 1 3.3 1.7l.5.8M22 18h-5.97a4 4 0 0 1-3.3-1.7l-.5-.8" />
        </svg>
        Shuffle
      </button>
    </div>
  )
}
