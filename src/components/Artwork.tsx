import { Music } from 'lucide-react'
import { useArtUrl } from '../lib/art'
import { cn } from '../lib/cn'
import { hueFor } from '../lib/parse'
import type { Track } from '../lib/db'

export function Artwork({
  track,
  className,
  rounded = 'rounded-md',
  iconSize = 18,
}: {
  track?: Track
  className?: string
  rounded?: string
  iconSize?: number
}) {
  const url = useArtUrl(track?.id, track?.hasArt)
  const hue = hueFor(track ? `${track.artist}${track.album ?? ''}` : '')
  return (
    <div
      className={cn('relative shrink-0 overflow-hidden', rounded, className)}
      style={
        url
          ? undefined
          : { background: `linear-gradient(135deg, hsl(${hue} 45% 32%), hsl(${(hue + 40) % 360} 50% 16%))` }
      }
    >
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover" draggable={false} />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-white/60">
          <Music size={iconSize} />
        </div>
      )}
    </div>
  )
}

/** 2×2 collage of the first covers, for playlists/folders. */
export function Collage({ tracks, className, rounded = 'rounded-lg' }: { tracks: Track[]; className?: string; rounded?: string }) {
  const firsts = tracks.slice(0, 4)
  if (firsts.length < 4) return <Artwork track={firsts[0]} className={className} rounded={rounded} iconSize={28} />
  return (
    <div className={cn('grid shrink-0 grid-cols-2 grid-rows-2 overflow-hidden', rounded, className)}>
      {firsts.map((t, i) => (
        <Artwork key={i} track={t} rounded="" className="h-full w-full" iconSize={14} />
      ))}
    </div>
  )
}
