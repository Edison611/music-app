import { ArrowDown, ArrowUp, Ellipsis, GripVertical, ListEnd, ListPlus, ListStart, MicVocal, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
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
  const { drag, handleProps } = useDragReorder(tracks.length, playlist?.onMove)

  const rowStyle = (i: number): CSSProperties | undefined => {
    if (!drag) return undefined
    const { from, to, dy, rowH } = drag
    if (i === from) return { transform: `translateY(${dy}px)`, position: 'relative', zIndex: 10 }
    if (from < to && i > from && i <= to) return { transform: `translateY(${-rowH}px)` }
    if (to < from && i >= to && i < from) return { transform: `translateY(${rowH}px)` }
    return undefined
  }

  return (
    <>
      <ul>
        {tracks.map((t, i) => (
          <li
            key={`${t.id}-${i}`}
            style={rowStyle(i)}
            className={cn(
              'row',
              drag && drag.from !== i && 'transition-transform duration-150',
              drag?.from === i && 'rounded-lg bg-surface-2 shadow-xl shadow-black/50',
            )}
          >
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
                className={cn('p-2 text-white/60 active:text-white', !playlist && '-mr-2')}
              >
                <Ellipsis size={20} />
              </button>
              {playlist && (
                <span
                  aria-label="Drag to reorder"
                  {...handleProps(i)}
                  className="-mr-2 cursor-grab touch-none p-2 text-white/40 select-none active:text-white"
                >
                  <GripVertical size={20} />
                </span>
              )}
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

interface DragState {
  from: number
  to: number
  /** Pointer offset from where the drag started, including any auto-scroll. */
  dy: number
  rowH: number
}

/**
 * Drag a row by its handle to a new position. Rows are all the same height, so the
 * target index is just the offset divided by row height. Scrolls the page when the
 * finger nears the top or bottom edge so long playlists can be reordered too.
 */
function useDragReorder(count: number, onMove?: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<DragState | null>(null)
  const session = useRef<{
    from: number
    to: number
    rowH: number
    startY: number
    startScroll: number
    lastY: number
    scroller: HTMLElement | null
    raf: number
  } | null>(null)

  const update = () => {
    const s = session.current
    if (!s) return
    const dy = s.lastY - s.startY + ((s.scroller?.scrollTop ?? 0) - s.startScroll)
    const to = Math.max(0, Math.min(count - 1, s.from + Math.round(dy / s.rowH)))
    s.to = to
    setDrag({ from: s.from, to, dy, rowH: s.rowH })
  }

  const autoScroll = () => {
    const s = session.current
    if (!s) return
    const el = s.scroller
    if (el) {
      const r = el.getBoundingClientRect()
      const edge = 70
      const speed =
        s.lastY < r.top + edge ? -(r.top + edge - s.lastY) / 4 : s.lastY > r.bottom - edge ? (s.lastY - (r.bottom - edge)) / 4 : 0
      if (speed) {
        const before = el.scrollTop
        el.scrollTop += Math.max(-18, Math.min(18, speed))
        if (el.scrollTop !== before) update()
      }
    }
    s.raf = requestAnimationFrame(autoScroll)
  }

  const end = (commit: boolean) => {
    const s = session.current
    if (!s) return
    cancelAnimationFrame(s.raf)
    session.current = null
    setDrag(null)
    if (commit && s.to !== s.from) onMove?.(s.from, s.to)
  }

  // Stop the auto-scroll loop if the list unmounts mid-drag.
  useEffect(() => () => cancelAnimationFrame(session.current?.raf ?? 0), [])

  const handleProps = (i: number) => ({
    onClick: (e: { stopPropagation(): void }) => e.stopPropagation(),
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (!onMove || (e.pointerType === 'mouse' && e.button !== 0)) return
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      const row = e.currentTarget.closest('li')
      const scroller = e.currentTarget.closest('main')
      session.current = {
        from: i,
        to: i,
        rowH: row?.getBoundingClientRect().height || 64,
        startY: e.clientY,
        startScroll: scroller?.scrollTop ?? 0,
        lastY: e.clientY,
        scroller,
        raf: 0,
      }
      navigator.vibrate?.(10)
      update()
      session.current.raf = requestAnimationFrame(autoScroll)
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      if (!session.current) return
      session.current.lastY = e.clientY
      update()
    },
    onPointerUp: () => end(true),
    onPointerCancel: () => end(false),
  })

  return { drag, handleProps }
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
