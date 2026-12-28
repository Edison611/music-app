import { ArrowDown, ArrowUp, Ellipsis, ListEnd, ListPlus, ListStart, MicVocal, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { cn } from '../lib/cn'
import type { Track } from '../lib/db'
import { formatTime } from '../lib/parse'
import { useMainArtists } from '../store/library'
import { useNav } from '../store/nav'
import { currentTrackId, usePlayer } from '../store/player'
import { Artwork } from './Artwork'
import { AddToPlaylistSheet } from './AddToPlaylistSheet'
import { EditTrackSheet } from './EditTrackSheet'
import { Sheet, SheetItem } from './Sheet'

export interface TrackListPlaylistCtx {
  id: string
  onRemove(index: number): void
  onMove(from: number, to: number): void
}

export function TrackList({
  tracks,
  playlist,
  showArtist = true,
}: {
  tracks: Track[]
  playlist?: TrackListPlaylistCtx
  showArtist?: boolean
}) {
  const playList = usePlayer((s) => s.playList)
  const current = usePlayer(currentTrackId)
  const isPlaying = usePlayer((s) => s.isPlaying)
  const [menu, setMenu] = useState<{ track: Track; index: number } | null>(null)

  return (
    <>
      <ul>
        {tracks.map((t, i) => (
          <li key={`${t.id}-${i}`} className="row">
            <div
              role="button"
              tabIndex={0}
              onClick={() =>
                playList(
                  tracks.map((x) => x.id),
                  i,
                )
              }
              className="flex items-center gap-3 px-4 py-2 active:bg-white/5"
            >
              <Artwork track={t} className="h-12 w-12" />
              <div className="min-w-0 flex-1">
                <div className={cn('truncate text-[15px]', current === t.id && 'text-accent')}>
                  {current === t.id && isPlaying && <PlayingBars />}
                  {t.title}
                </div>
                <div className="truncate text-[13px] text-muted">
                  {showArtist ? t.artist : formatTime(t.duration)}
                  {showArtist && t.duration ? ` · ${formatTime(t.duration)}` : ''}
                </div>
              </div>
              <button
                aria-label="More"
                onClick={(e) => {
                  e.stopPropagation()
                  setMenu({ track: t, index: i })
                }}
                className="-mr-2 p-2 text-white/60 active:text-white"
              >
                <Ellipsis size={20} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      <TrackMenu
        target={menu}
        onClose={() => setMenu(null)}
        playlist={playlist}
        total={tracks.length}
        showGoToArtist={showArtist}
      />
    </>
  )
}

function PlayingBars() {
  return (
    <span className="mr-1.5 inline-flex h-3 items-end gap-[2px] align-baseline">
      {[0, 1, 2].map((i) => (
        <span key={i} className="bar h-full w-[3px] rounded-sm bg-accent" style={{ animationDelay: `${i * 0.2}s` }} />
      ))}
    </span>
  )
}

export function TrackMenu({
  target,
  onClose,
  playlist,
  total = 0,
  showGoToArtist = true,
}: {
  target: { track: Track; index: number } | null
  onClose(): void
  playlist?: TrackListPlaylistCtx
  total?: number
  showGoToArtist?: boolean
}) {
  const playNext = usePlayer((s) => s.playNext)
  const addToQueue = usePlayer((s) => s.addToQueue)
  const push = useNav((s) => s.push)
  const setNowPlaying = useNav((s) => s.setNowPlaying)
  const mainArtist = useMainArtists()
  const [adding, setAdding] = useState<Track | null>(null)
  const [editing, setEditing] = useState<Track | null>(null)

  const t = target?.track
  const act = (fn: () => void) => () => {
    fn()
    onClose()
  }

  return (
    <>
      <Sheet open={!!target} onClose={onClose}>
        {t && (
          <>
            <div className="mb-2 flex items-center gap-3 px-2 pb-3">
              <Artwork track={t} className="h-12 w-12" />
              <div className="min-w-0">
                <div className="truncate font-medium">{t.title}</div>
                <div className="truncate text-sm text-muted">{t.artist}</div>
              </div>
            </div>
            <div className="border-t border-line pt-1">
              <SheetItem icon={<ListStart size={20} />} label="Play next" onClick={act(() => playNext([t.id]))} />
              <SheetItem icon={<ListEnd size={20} />} label="Add to queue" onClick={act(() => addToQueue([t.id]))} />
              <SheetItem
                icon={<ListPlus size={20} />}
                label="Add to playlist"
                onClick={() => {
                  setAdding(t)
                  onClose()
                }}
              />
              <SheetItem
                icon={<Pencil size={20} />}
                label="Edit artist & title"
                onClick={() => {
                  setEditing(t)
                  onClose()
                }}
              />
              {showGoToArtist && (
                <SheetItem
                  icon={<MicVocal size={20} />}
                  label="Go to artist"
                  onClick={act(() => {
                    setNowPlaying(false)
                    push({ type: 'artist', name: mainArtist.get(t.id) ?? t.artist })
                  })}
                />
              )}
              {playlist && target && (
                <>
                  {target.index > 0 && (
                    <SheetItem
                      icon={<ArrowUp size={20} />}
                      label="Move up"
                      onClick={act(() => playlist.onMove(target.index, target.index - 1))}
                    />
                  )}
                  {target.index < total - 1 && (
                    <SheetItem
                      icon={<ArrowDown size={20} />}
                      label="Move down"
                      onClick={act(() => playlist.onMove(target.index, target.index + 1))}
                    />
                  )}
                  <SheetItem
                    danger
                    icon={<Trash2 size={20} />}
                    label="Remove from playlist"
                    onClick={act(() => playlist.onRemove(target.index))}
                  />
                </>
              )}
            </div>
          </>
        )}
      </Sheet>
      <AddToPlaylistSheet trackIds={adding ? [adding.id] : null} onClose={() => setAdding(null)} />
      <EditTrackSheet track={editing} onClose={() => setEditing(null)} />
    </>
  )
}
