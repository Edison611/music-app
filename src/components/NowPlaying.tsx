import { ChevronDown, Ellipsis, ListMusic, Pause, Play, Repeat, Repeat1, RotateCcw, RotateCw, Shuffle, SkipBack, SkipForward, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useArtUrl } from '../lib/art'
import { cn } from '../lib/cn'
import { formatTime, hueFor } from '../lib/parse'
import { useLibrary } from '../store/library'
import { useNav } from '../store/nav'
import { currentTrackId, usePlayer } from '../store/player'
import { Artwork } from './Artwork'
import { TrackMenu } from './TrackList'

export function NowPlaying() {
  const open = useNav((s) => s.nowPlayingOpen)
  const setOpen = useNav((s) => s.setNowPlaying)
  const id = usePlayer(currentTrackId)
  const track = useLibrary((s) => (id ? s.tracks[id] : undefined))
  const [showQueue, setShowQueue] = useState(false)
  const [menu, setMenu] = useState(false)
  const artUrl = useArtUrl(track?.id, track?.hasArt)
  const color = useAverageColor(artUrl, track ? hueFor(`${track.artist}${track.album ?? ''}`) : 0)

  useEffect(() => {
    if (!track && open) setOpen(false)
  }, [track, open, setOpen])

  if (!open || !track) return null

  return (
    <div
      className="animate-player-up fixed inset-0 z-40 flex flex-col"
      style={{ background: `linear-gradient(180deg, ${color} 0%, #0a0a0a 85%)` }}
    >
      <div className="pt-safe flex items-center justify-between px-4">
        <button aria-label="Close" onClick={() => setOpen(false)} className="press -ml-2 p-2">
          <ChevronDown size={28} />
        </button>
        <div className="text-center text-[12px] font-semibold tracking-wider text-white/70 uppercase">
          {showQueue ? 'Up next' : 'Now playing'}
        </div>
        <button aria-label="More" onClick={() => setMenu(true)} className="press -mr-2 p-2">
          <Ellipsis size={24} />
        </button>
      </div>

      {showQueue ? (
        <QueueView />
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center px-7 py-3">
          <Artwork
            track={track}
            className="aspect-square w-full max-w-[min(85vw,420px,44dvh)] shadow-2xl shadow-black/60"
            rounded="rounded-2xl"
            iconSize={64}
          />
        </div>
      )}

      <div className="pb-safe px-7">
        <div className="mb-3 min-w-0">
          <div className="truncate text-[22px] font-bold">{track.title}</div>
          <div className="truncate text-[16px] text-white/70">{track.artist}</div>
        </div>
        <Scrubber fallbackDuration={track.duration} />
        <Controls />
        <div className="-mt-1 flex items-center justify-between">
          <div className="-ml-2 flex items-center">
            <SkipSeconds by={-10} fallbackDuration={track.duration} />
            <SkipSeconds by={10} fallbackDuration={track.duration} />
          </div>
          <button
            aria-label="Queue"
            onClick={() => setShowQueue((v) => !v)}
            className={cn('press p-2', showQueue ? 'text-accent' : 'text-white/70')}
          >
            <ListMusic size={22} />
          </button>
        </div>
      </div>

      <TrackMenu target={menu ? { track, index: 0 } : null} onClose={() => setMenu(false)} />
    </div>
  )
}

function Scrubber({ fallbackDuration }: { fallbackDuration?: number }) {
  const position = usePlayer((s) => s.position)
  const duration = usePlayer((s) => s.duration) || fallbackDuration || 0
  const seek = usePlayer((s) => s.seek)
  const [drag, setDrag] = useState<number | null>(null)
  const value = drag ?? position
  const pct = duration ? (value / duration) * 100 : 0

  const commit = () => {
    if (drag != null) seek(drag)
    setDrag(null)
  }

  return (
    <div>
      <input
        type="range"
        className="scrubber"
        min={0}
        max={duration || 1}
        step={0.1}
        value={Math.min(value, duration || 1)}
        style={{ ['--pct' as string]: `${pct}%` }}
        onChange={(e) => setDrag(Number(e.target.value))}
        onPointerUp={commit}
        onTouchEnd={commit}
        onKeyUp={commit}
        aria-label="Seek"
      />
      <div className="-mt-1 flex justify-between text-[12px] text-white/60 tabular-nums">
        <span>{formatTime(value)}</span>
        <span>-{formatTime(Math.max(0, duration - value))}</span>
      </div>
    </div>
  )
}

function Controls() {
  const isPlaying = usePlayer((s) => s.isPlaying)
  const shuffle = usePlayer((s) => s.shuffle)
  const repeat = usePlayer((s) => s.repeat)
  const { togglePlay, next, prev, toggleShuffle, cycleRepeat } = usePlayer.getState()

  return (
    <div className="flex items-center justify-between py-3">
      <button
        aria-label="Shuffle"
        onClick={toggleShuffle}
        className={cn('press relative p-2', shuffle ? 'text-accent' : 'text-white/70')}
      >
        <Shuffle size={22} />
        {shuffle && <Dot />}
      </button>
      <button aria-label="Previous" onClick={prev} className="press p-2">
        <SkipBack size={34} fill="currentColor" />
      </button>
      <button
        aria-label={isPlaying ? 'Pause' : 'Play'}
        onClick={togglePlay}
        className="press flex h-[72px] w-[72px] items-center justify-center rounded-full bg-white text-black"
      >
        {isPlaying ? <Pause size={32} fill="currentColor" /> : <Play size={32} fill="currentColor" className="ml-1" />}
      </button>
      <button aria-label="Next" onClick={() => next()} className="press p-2">
        <SkipForward size={34} fill="currentColor" />
      </button>
      <button
        aria-label={`Repeat ${repeat}`}
        onClick={cycleRepeat}
        className={cn('press relative p-2', repeat !== 'off' ? 'text-accent' : 'text-white/70')}
      >
        {repeat === 'one' ? <Repeat1 size={22} /> : <Repeat size={22} />}
        {repeat !== 'off' && <Dot />}
      </button>
    </div>
  )
}

function SkipSeconds({ by, fallbackDuration }: { by: number; fallbackDuration?: number }) {
  const Icon = by < 0 ? RotateCcw : RotateCw
  const onClick = () => {
    const { position, duration, seek } = usePlayer.getState()
    const d = duration || fallbackDuration || 0
    seek(Math.max(0, d ? Math.min(d - 0.5, position + by) : position + by))
  }
  return (
    <button
      aria-label={by < 0 ? `Back ${-by} seconds` : `Forward ${by} seconds`}
      onClick={onClick}
      className="press relative p-2 text-white/70"
    >
      <Icon size={26} strokeWidth={1.75} />
      <span className="absolute inset-0 flex items-center justify-center pt-[1px] text-[9px] font-bold">
        {Math.abs(by)}
      </span>
    </button>
  )
}

const Dot = () => <span className="absolute bottom-0 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-accent" />

function QueueView() {
  const queue = usePlayer((s) => s.queue)
  const index = usePlayer((s) => s.index)
  const jumpTo = usePlayer((s) => s.jumpTo)
  const remove = usePlayer((s) => s.removeFromQueue)
  const tracks = useLibrary((s) => s.tracks)
  const upcoming = queue.map((id, i) => ({ id, i })).slice(index + 1)

  return (
    <div className="scrollbar-none flex-1 overflow-y-auto px-2 py-2">
      {upcoming.length === 0 && <p className="px-4 py-10 text-center text-white/50">Nothing up next</p>}
      {upcoming.map(({ id, i }) => {
        const t = tracks[id]
        if (!t) return null
        return (
          <div key={`${id}-${i}`} className="row flex items-center gap-3 rounded-lg px-2 py-1.5 active:bg-white/5">
            <button onClick={() => jumpTo(i)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <Artwork track={t} className="h-10 w-10" />
              <div className="min-w-0">
                <div className="truncate text-[14px]">{t.title}</div>
                <div className="truncate text-[12px] text-white/60">{t.artist}</div>
              </div>
            </button>
            <button aria-label="Remove from queue" onClick={() => remove(i)} className="p-2 text-white/50">
              <X size={18} />
            </button>
          </div>
        )
      })}
    </div>
  )
}

/** Muted average colour of the cover, for the Now Playing backdrop. */
function useAverageColor(url: string | null, fallbackHue: number): string {
  const fallback = `hsl(${fallbackHue} 35% 28%)`
  const [color, setColor] = useState(fallback)
  useEffect(() => {
    if (!url) {
      setColor(fallback)
      return
    }
    let alive = true
    const img = new Image()
    img.onload = () => {
      try {
        const c = document.createElement('canvas')
        c.width = c.height = 8
        const ctx = c.getContext('2d')!
        ctx.drawImage(img, 0, 0, 8, 8)
        const d = ctx.getImageData(0, 0, 8, 8).data
        let r = 0, g = 0, b = 0
        for (let i = 0; i < d.length; i += 4) {
          r += d[i]
          g += d[i + 1]
          b += d[i + 2]
        }
        const n = d.length / 4
        // Darken so white text always reads.
        const k = 0.55
        if (alive) setColor(`rgb(${Math.round((r / n) * k)}, ${Math.round((g / n) * k)}, ${Math.round((b / n) * k)})`)
      } catch {
        /* ignore */
      }
    }
    img.src = url
    return () => {
      alive = false
    }
  }, [url, fallback])
  return color
}
