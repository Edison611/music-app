import { ArrowDownUp, ChevronRight, Folder, Search, X } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { Collage } from '../components/Artwork'
import { Header, PlayButtons, StatusBanner } from '../components/Chrome'
import { TrackList } from '../components/TrackList'
import { cn } from '../lib/cn'
import type { Track } from '../lib/db'
import { plural, sortKey } from '../lib/parse'
import { useLibrary, useMainArtists } from '../store/library'
import { useNav } from '../store/nav'
import { usePlayer } from '../store/player'

type Segment = 'songs' | 'artists' | 'folders'
type Sort = 'recent' | 'title' | 'artist'
const SORT_LABEL: Record<Sort, string> = { recent: 'Recently added', title: 'Title', artist: 'Artist' }

function readPref<T extends string>(key: string, fallback: T): T {
  try {
    return (localStorage.getItem(key) as T) || fallback
  } catch {
    return fallback
  }
}
function writePref(key: string, v: string) {
  try {
    localStorage.setItem(key, v)
  } catch {
    /* ignore */
  }
}

let lastQuery = ''

export function sortTracks(tracks: Track[], sort: Sort, artistOf: (t: Track) => string = (t) => t.artist): Track[] {
  const a = tracks.slice()
  if (sort === 'recent') a.sort((x, y) => y.addedAt - x.addedAt || x.title.localeCompare(y.title))
  if (sort === 'title') a.sort((x, y) => sortKey(x.title).localeCompare(sortKey(y.title)))
  if (sort === 'artist')
    a.sort(
      (x, y) => sortKey(artistOf(x)).localeCompare(sortKey(artistOf(y))) || sortKey(x.title).localeCompare(sortKey(y.title)),
    )
  return a
}

export function LibraryScreen() {
  const tracksById = useLibrary((s) => s.tracks)
  const folder = useLibrary((s) => s.folder)
  const playList = usePlayer((s) => s.playList)
  const push = useNav((s) => s.push)
  const [segment, setSegmentState] = useState<Segment>(() => readPref('tunes.segment', 'songs'))
  const [sort, setSortState] = useState<Sort>(() => readPref('tunes.sort', 'recent'))
  // Kept outside the component so the search survives opening an artist and coming back.
  const [query, setQueryState] = useState(() => lastQuery)
  const setQuery = (q: string) => {
    lastQuery = q
    setQueryState(q)
  }

  const setSegment = (s: Segment) => {
    setSegmentState(s)
    writePref('tunes.segment', s)
  }
  const cycleSort = () => {
    const order: Sort[] = ['recent', 'title', 'artist']
    const next = order[(order.indexOf(sort) + 1) % order.length]
    setSortState(next)
    writePref('tunes.sort', next)
  }

  const mainArtist = useMainArtists()
  const artistOf = useCallback((t: Track) => mainArtist.get(t.id) ?? t.artist, [mainArtist])
  const all = useMemo(() => Object.values(tracksById), [tracksById])
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const base = q
      ? all.filter((t) => `${t.title} ${t.artist} ${artistOf(t)} ${t.album ?? ''} ${t.fileName}`.toLowerCase().includes(q))
      : all
    return sortTracks(base, sort, artistOf)
  }, [all, query, sort, artistOf])

  const artists = useMemo(() => groupBy(filtered, artistOf), [filtered, artistOf])
  const folders = useMemo(() => groupBy(filtered.filter((t) => t.folder), (t) => t.folder.split('/')[0]), [filtered])

  const ids = filtered.map((t) => t.id)

  return (
    <div>
      <Header title="Library" />
      <div className="px-4 pb-3">
        <div className="flex items-center gap-2 rounded-xl bg-surface px-3 py-2.5">
          <Search size={18} className="text-white/40" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Songs, artists"
            className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-white/35"
          />
          {query && (
            <button aria-label="Clear search" onClick={() => setQuery('')}>
              <X size={18} className="text-white/50" />
            </button>
          )}
        </div>
        <div className="mt-3 flex items-center gap-2">
          {(['songs', 'artists', ...(folders.length ? ['folders'] : [])] as Segment[]).map((s) => (
            <button
              key={s}
              onClick={() => setSegment(s)}
              className={cn(
                'press rounded-full px-4 py-1.5 text-[13px] font-semibold capitalize',
                segment === s ? 'bg-accent text-black' : 'bg-surface-2 text-white/80',
              )}
            >
              {s}
            </button>
          ))}
          {segment === 'songs' && (
            <button onClick={cycleSort} className="ml-auto flex items-center gap-1.5 text-[13px] text-white/60">
              <ArrowDownUp size={14} />
              {SORT_LABEL[sort]}
            </button>
          )}
        </div>
      </div>

      <StatusBanner />

      {all.length === 0 ? (
        <EmptyLibrary folderName={folder?.name} />
      ) : segment === 'songs' || (segment === 'folders' && !folders.length) ? (
        <>
          <PlayButtons
            disabled={!ids.length}
            onPlay={() => playList(ids, 0, { shuffle: false })}
            onShuffle={() => playList(ids, undefined, { shuffle: true })}
          />
          <div className="px-4 pb-1 text-[12px] text-white/45">{plural(ids.length, 'song')}</div>
          <TrackList tracks={filtered} />
        </>
      ) : (
        <GroupList
          groups={segment === 'artists' ? artists : folders}
          icon={segment === 'folders'}
          onOpen={(name) => push(segment === 'artists' ? { type: 'artist', name } : { type: 'folder', path: name })}
        />
      )}
    </div>
  )
}

function groupBy(tracks: Track[], key: (t: Track) => string) {
  const map = new Map<string, Track[]>()
  for (const t of tracks) {
    const k = key(t)
    const list = map.get(k)
    if (list) list.push(t)
    else map.set(k, [t])
  }
  return [...map.entries()]
    .map(([name, tracks]) => ({ name, tracks }))
    .sort((a, b) => sortKey(a.name).localeCompare(sortKey(b.name)))
}

function GroupList({
  groups,
  icon,
  onOpen,
}: {
  groups: { name: string; tracks: Track[] }[]
  icon: boolean
  onOpen(name: string): void
}) {
  return (
    <ul className="pt-1">
      {groups.map((g) => (
        <li key={g.name} className="row">
          <button onClick={() => onOpen(g.name)} className="flex w-full items-center gap-3 px-4 py-2 text-left active:bg-white/5">
            {icon ? (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-surface-2">
                <Folder size={24} className="text-accent" fill="currentColor" fillOpacity={0.2} />
              </div>
            ) : (
              <Collage tracks={g.tracks} className="h-14 w-14" rounded="rounded-full" />
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-medium">{g.name}</div>
              <div className="text-[13px] text-muted">
                {g.tracks.length} song{g.tracks.length === 1 ? '' : 's'}
              </div>
            </div>
            <ChevronRight size={18} className="text-white/30" />
          </button>
        </li>
      ))}
    </ul>
  )
}

function EmptyLibrary({ folderName }: { folderName?: string }) {
  const phase = useLibrary((s) => s.sync.phase)
  const busy = phase === 'listing' || phase === 'downloading'
  return (
    <div className="px-8 py-16 text-center text-white/55">
      <p className="text-[15px]">{busy ? 'Getting your songs ready…' : 'No songs yet'}</p>
      {!busy && folderName && (
        <p className="mt-2 text-[13px] text-white/40">
          Add audio files to “{folderName}” in Google Drive and they’ll show up here.
        </p>
      )}
    </div>
  )
}
