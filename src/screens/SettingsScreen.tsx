import { ChevronRight, ClipboardCopy, Folder, HardDrive, LogOut, RefreshCw, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Header, StatusBanner } from '../components/Chrome'
import { Sheet, SheetItem } from '../components/Sheet'
import { startSignIn } from '../lib/auth'
import type { Track } from '../lib/db'
import { formatBytes, sortKey } from '../lib/parse'
import { clearPlaylog, playlogText } from '../lib/playlog'
import { useLibrary, useMainArtists } from '../store/library'
import { useNav } from '../store/nav'
import { toast } from '../store/toast'

/** Plain-text dump of every song grouped by main artist, for fixing names by hand. */
async function copyArtistList(tracks: Record<string, Track>, mainArtist: Map<string, string>) {
  const groups = new Map<string, Track[]>()
  for (const t of Object.values(tracks)) {
    const main = mainArtist.get(t.id) ?? t.artist
    groups.set(main, [...(groups.get(main) ?? []), t])
  }
  const text = [...groups.entries()]
    .sort(([a], [b]) => sortKey(a).localeCompare(sortKey(b)))
    .map(([main, list]) =>
      [
        `## ${main} (${list.length})`,
        ...list.map((t) => `- ${t.artist} | ${t.title} | ${t.folder ? `${t.folder}/` : ''}${t.fileName}`),
      ].join('\n'),
    )
    .join('\n\n')
  await copyText(text, `Copied ${groups.size} artists`)
}

async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast(done)
  } catch {
    // Clipboard blocked (e.g. older iOS): fall back to the share sheet.
    try {
      await navigator.share({ text })
    } catch {
      toast("Couldn't copy")
    }
  }
}

export function SettingsScreen() {
  const account = useLibrary((s) => s.account)
  const folder = useLibrary((s) => s.folder)
  const tracks = useLibrary((s) => s.tracks)
  const sync = useLibrary((s) => s.sync)
  const syncNow = useLibrary((s) => s.syncNow)
  const signOut = useLibrary((s) => s.signOut)
  const push = useNav((s) => s.push)
  const mainArtist = useMainArtists()
  const [signingOut, setSigningOut] = useState(false)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [estimate, setEstimate] = useState<{ usage?: number; quota?: number } | null>(null)

  const used = useMemo(() => Object.values(tracks).reduce((s, t) => s + (t.size ?? 0), 0), [tracks])
  const count = Object.keys(tracks).length
  const busy = sync.phase === 'listing' || sync.phase === 'downloading'

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => {})
    navigator.storage?.estimate?.().then(setEstimate).catch(() => {})
  }, [count])

  return (
    <div className="pb-6">
      <Header title="Settings" />
      <StatusBanner />

      <Section title="Google account">
        {account ? (
          <div className="flex items-center gap-3 px-4 py-3">
            {account.photoLink ? (
              <img src={account.photoLink} alt="" className="h-10 w-10 rounded-full" referrerPolicy="no-referrer" />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent font-bold text-black">
                {account.displayName[0]}
              </div>
            )}
            <div className="min-w-0">
              <div className="truncate text-[15px] font-medium">{account.displayName}</div>
              <div className="truncate text-[13px] text-muted">{account.emailAddress}</div>
            </div>
          </div>
        ) : (
          <Row icon={<HardDrive size={20} />} label="Connect Google Drive" onClick={startSignIn} />
        )}
      </Section>

      <Section title="Library">
        <Row
          icon={<Folder size={20} />}
          label="Music folder"
          value={folder?.name ?? 'Not set'}
          onClick={account ? () => push({ type: 'folderPicker' }) : undefined}
        />
        <Row
          icon={<RefreshCw size={20} className={busy ? 'animate-spin' : ''} />}
          label={busy ? 'Syncing…' : 'Sync now'}
          value={sync.lastSyncedAt ? `Last: ${timeAgo(sync.lastSyncedAt)}` : undefined}
          onClick={account && folder && !busy ? () => void syncNow() : undefined}
        />
        <Row
          icon={<ClipboardCopy size={20} />}
          label="Copy artist list"
          onClick={count ? () => void copyArtistList(tracks, mainArtist) : undefined}
        />
      </Section>

      <Section title="Storage on this device">
        <div className="space-y-1.5 px-4 py-3 text-[14px]">
          <Line label="Songs" value={`${count}`} />
          <Line label="Music size" value={formatBytes(used)} />
          {estimate?.quota ? <Line label="Available to app" value={formatBytes(estimate.quota)} /> : null}
          <Line
            label="Protected from cleanup"
            value={persisted == null ? 'Unknown' : persisted ? 'Yes' : 'No (add to Home Screen)'}
          />
        </div>
      </Section>

      {account && (
        <Section>
          <Row icon={<LogOut size={20} className="text-red-400" />} label="Sign out" danger onClick={() => setSigningOut(true)} />
        </Section>
      )}

      <Section title="About">
        <div className="space-y-1.5 px-4 py-3 text-[14px]">
          <Line label="Version" value={`${__APP_VERSION__} (${__BUILD__.commit})`} />
          <Line label="Built" value={formatBuildTime(__BUILD__.time)} />
        </div>
        <Row icon={<ClipboardCopy size={20} />} label="Copy playback log" onClick={() => void copyText(playlogText(), 'Copied playback log')} />
        <Row
          icon={<Trash2 size={20} />}
          label="Clear playback log"
          onClick={() => {
            clearPlaylog()
            toast('Playback log cleared')
          }}
        />
      </Section>

      <p className="px-6 pt-4 text-center text-[12px] text-white/30">
        Tunes reads your Drive folder and keeps a copy of each song on this device for offline play.
      </p>

      <Sheet open={signingOut} onClose={() => setSigningOut(false)}>
        <h2 className="px-2 pb-1 text-lg font-semibold">Sign out?</h2>
        <p className="px-2 pb-3 text-[14px] text-muted">You can keep the downloaded songs to listen offline.</p>
        <SheetItem
          icon={<LogOut size={20} />}
          label="Sign out, keep songs on device"
          onClick={() => {
            setSigningOut(false)
            void signOut(true)
          }}
        />
        <SheetItem
          danger
          icon={<LogOut size={20} />}
          label="Sign out and remove all songs"
          onClick={() => {
            setSigningOut(false)
            void signOut(false)
          }}
        />
      </Sheet>
    </div>
  )
}

function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="px-4 pt-4">
      {title && <h2 className="px-1 pb-2 text-[12px] font-semibold tracking-wider text-white/45 uppercase">{title}</h2>}
      <div className="divide-y divide-white/5 overflow-hidden rounded-2xl bg-surface">{children}</div>
    </section>
  )
}

function Row({
  icon,
  label,
  value,
  onClick,
  danger,
}: {
  icon: ReactNode
  label: string
  value?: string
  onClick?: () => void
  danger?: boolean
}) {
  return (
    <button
      disabled={!onClick}
      onClick={onClick}
      className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-white/5 disabled:active:bg-transparent"
    >
      <span className="text-white/70">{icon}</span>
      <span className={`flex-1 text-[15px] ${danger ? 'text-red-400' : ''}`}>{label}</span>
      {value && <span className="max-w-[45%] truncate text-[14px] text-muted">{value}</span>}
      {onClick && !danger && <ChevronRight size={18} className="text-white/30" />}
    </button>
  )
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-white/60">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  )
}

function formatBuildTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function timeAgo(ts: number) {
  const s = Math.round((Date.now() - ts) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}
