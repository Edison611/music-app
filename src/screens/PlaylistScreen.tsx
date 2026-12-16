import { Check, Ellipsis, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Artwork, Collage } from '../components/Artwork'
import { Header, PlayButtons } from '../components/Chrome'
import { NameDialog } from '../components/NameDialog'
import { Sheet, SheetItem } from '../components/Sheet'
import { TrackList } from '../components/TrackList'
import { cn } from '../lib/cn'
import type { Track } from '../lib/db'
import { formatTime, plural, sortKey } from '../lib/parse'
import { useLibrary } from '../store/library'
import { useNav } from '../store/nav'
import { usePlayer } from '../store/player'

export function PlaylistScreen({ id }: { id: string }) {
  const playlist = useLibrary((s) => s.playlists[id])
  const tracksById = useLibrary((s) => s.tracks)
  const { renamePlaylist, deletePlaylist, removeFromPlaylist, moveInPlaylist } = useLibrary.getState()
  const playList = usePlayer((s) => s.playList)
  const pop = useNav((s) => s.pop)
  const [menu, setMenu] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [adding, setAdding] = useState(false)

  // Keep original indices so remove/move act on the right entry even if some songs are missing locally.
  const entries = useMemo(
    () =>
      (playlist?.trackIds ?? [])
        .map((tid, index) => ({ track: tracksById[tid], index }))
        .filter((e): e is { track: Track; index: number } => !!e.track),
    [playlist, tracksById],
  )

  if (!playlist) {
    return (
      <div>
        <Header title="Playlist" back />
        <p className="px-4 py-16 text-center text-white/50">This playlist was deleted.</p>
      </div>
    )
  }

  const tracks = entries.map((e) => e.track)
  const ids = tracks.map((t) => t.id)
  const total = tracks.reduce((s, t) => s + (t.duration ?? 0), 0)

  return (
    <div>
      <Header
        title={playlist.name}
        back
        right={
          <button aria-label="Playlist options" onClick={() => setMenu(true)} className="press p-2">
            <Ellipsis size={24} />
          </button>
        }
      />
      <div className="flex flex-col items-center px-4 pt-2 pb-1 text-center">
        <Collage tracks={tracks} className="h-44 w-44 shadow-xl shadow-black/50" rounded="rounded-xl" />
        <h2 className="mt-4 text-[22px] font-bold">{playlist.name}</h2>
        <p className="text-[13px] text-muted">
          {plural(tracks.length, 'song')}
          {total ? ` · ${formatTime(total)}` : ''}
        </p>
      </div>
      <PlayButtons
        disabled={!ids.length}
        onPlay={() => playList(ids, 0, { shuffle: false })}
        onShuffle={() => playList(ids, undefined, { shuffle: true })}
      />
      <button onClick={() => setAdding(true)} className="flex w-full items-center gap-3 px-4 py-2 active:bg-white/5">
        <div className="flex h-12 w-12 items-center justify-center rounded-md bg-surface-2">
          <Plus size={22} />
        </div>
        <span className="text-[15px]">Add songs</span>
      </button>
      <TrackList
        tracks={tracks}
        playlist={{
          id,
          onRemove: (i) => removeFromPlaylist(id, entries[i].index),
          onMove: (from, to) => moveInPlaylist(id, entries[from].index, entries[to].index),
        }}
      />

      <Sheet open={menu} onClose={() => setMenu(false)}>
        <SheetItem
          icon={<Pencil size={20} />}
          label="Rename"
          onClick={() => {
            setMenu(false)
            setRenaming(true)
          }}
        />
        <SheetItem
          danger
          icon={<Trash2 size={20} />}
          label="Delete playlist"
          onClick={() => {
            setMenu(false)
            setConfirmDelete(true)
          }}
        />
      </Sheet>

      <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)}>
        <div className="px-2 pb-2">
          <h2 className="text-lg font-semibold">Delete “{playlist.name}”?</h2>
          <p className="mt-1 text-[14px] text-muted">The songs stay in your library.</p>
          <div className="mt-5 flex gap-3">
            <button onClick={() => setConfirmDelete(false)} className="press flex-1 rounded-full bg-surface-2 py-3 font-medium">
              Cancel
            </button>
            <button
              onClick={() => {
                setConfirmDelete(false)
                pop()
                deletePlaylist(id)
              }}
              className="press flex-1 rounded-full bg-red-500 py-3 font-semibold"
            >
              Delete
            </button>
          </div>
        </div>
      </Sheet>

      <NameDialog
        open={renaming}
        title="Rename playlist"
        confirm="Save"
        initial={playlist.name}
        onClose={() => setRenaming(false)}
        onSubmit={(name) => {
          renamePlaylist(id, name)
          setRenaming(false)
        }}
      />

      <AddSongsSheet open={adding} playlistId={id} onClose={() => setAdding(false)} />
    </div>
  )
}

function AddSongsSheet({ open, playlistId, onClose }: { open: boolean; playlistId: string; onClose(): void }) {
  const tracksById = useLibrary((s) => s.tracks)
  const inPlaylist = useLibrary((s) => s.playlists[playlistId]?.trackIds)
  const addToPlaylist = useLibrary((s) => s.addToPlaylist)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string[]>([])

  const existing = useMemo(() => new Set(inPlaylist), [inPlaylist])
  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return Object.values(tracksById)
      .filter((t) => !q || `${t.title} ${t.artist}`.toLowerCase().includes(q))
      .sort((a, b) => sortKey(a.title).localeCompare(sortKey(b.title)))
  }, [tracksById, query])

  const close = () => {
    setPicked([])
    setQuery('')
    onClose()
  }

  return (
    <Sheet open={open} onClose={close} className="flex h-[85dvh] flex-col overflow-hidden">
      <div className="flex items-center justify-between px-2 pb-3">
        <button onClick={close} className="text-[15px] text-white/70">
          Cancel
        </button>
        <h2 className="text-[16px] font-semibold">Add songs</h2>
        <button
          disabled={!picked.length}
          onClick={() => {
            addToPlaylist(playlistId, picked)
            close()
          }}
          className="text-[15px] font-semibold text-accent disabled:opacity-40"
        >
          Add{picked.length ? ` (${picked.length})` : ''}
        </button>
      </div>
      <div className="mx-2 mb-2 flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2.5">
        <Search size={18} className="text-white/40" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search your library"
          className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-white/35"
        />
      </div>
      <div className="-mx-4 flex-1 overflow-y-auto">
        {list.map((t) => {
          const on = picked.includes(t.id)
          return (
            <button
              key={t.id}
              onClick={() => setPicked((p) => (on ? p.filter((x) => x !== t.id) : [...p, t.id]))}
              className="row flex w-full items-center gap-3 px-4 py-2 text-left active:bg-white/5"
            >
              <Artwork track={t} className="h-11 w-11" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px]">{t.title}</div>
                <div className="truncate text-[13px] text-muted">
                  {t.artist}
                  {existing.has(t.id) ? ' · In playlist' : ''}
                </div>
              </div>
              <span
                className={cn(
                  'flex h-6 w-6 items-center justify-center rounded-full border',
                  on ? 'border-accent bg-accent text-black' : 'border-white/30',
                )}
              >
                {on && <Check size={16} strokeWidth={3} />}
              </span>
            </button>
          )
        })}
      </div>
    </Sheet>
  )
}
