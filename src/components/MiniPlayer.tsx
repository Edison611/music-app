import { Pause, Play, SkipForward } from 'lucide-react'
import { useLibrary } from '../store/library'
import { useNav } from '../store/nav'
import { currentTrackId, usePlayer } from '../store/player'
import { Artwork } from './Artwork'

export function MiniPlayer() {
  const id = usePlayer(currentTrackId)
  const track = useLibrary((s) => (id ? s.tracks[id] : undefined))
  const isPlaying = usePlayer((s) => s.isPlaying)
  const position = usePlayer((s) => s.position)
  const duration = usePlayer((s) => s.duration || track?.duration || 0)
  const togglePlay = usePlayer((s) => s.togglePlay)
  const next = usePlayer((s) => s.next)
  const open = useNav((s) => s.setNowPlaying)

  if (!track) return null
  const pct = duration ? Math.min(100, (position / duration) * 100) : 0

  return (
    <div className="px-2 pb-1">
      <div
        role="button"
        tabIndex={0}
        onClick={() => open(true)}
        className="relative flex items-center gap-3 overflow-hidden rounded-xl bg-surface-2/95 p-2 pr-3 shadow-lg shadow-black/40 backdrop-blur"
      >
        <Artwork track={track} className="h-10 w-10" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-medium">{track.title}</div>
          <div className="truncate text-[12px] text-muted">{track.artist}</div>
        </div>
        <button
          aria-label={isPlaying ? 'Pause' : 'Play'}
          onClick={(e) => {
            e.stopPropagation()
            togglePlay()
          }}
          className="press p-2"
        >
          {isPlaying ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" />}
        </button>
        <button
          aria-label="Next"
          onClick={(e) => {
            e.stopPropagation()
            next()
          }}
          className="press p-2"
        >
          <SkipForward size={22} fill="currentColor" />
        </button>
        <div className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-white/10">
          <div className="h-full rounded-full bg-white/80" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  )
}
