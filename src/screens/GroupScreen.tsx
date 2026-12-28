import { useMemo } from 'react'
import { Collage } from '../components/Artwork'
import { Header, PlayButtons } from '../components/Chrome'
import { TrackList } from '../components/TrackList'
import { formatTime, plural, sortKey } from '../lib/parse'
import { useLibrary, useMainArtists } from '../store/library'
import { usePlayer } from '../store/player'

/** Artist page or top-level Drive sub-folder page. */
export function GroupScreen({ kind, name }: { kind: 'artist' | 'folder'; name: string }) {
  const tracksById = useLibrary((s) => s.tracks)
  const mainArtist = useMainArtists()
  const playList = usePlayer((s) => s.playList)

  const tracks = useMemo(() => {
    const all = Object.values(tracksById)
    const match =
      kind === 'artist'
        ? all.filter((t) => (mainArtist.get(t.id) ?? t.artist) === name)
        : all.filter((t) => t.folder === name || t.folder.startsWith(`${name}/`))
    return match.sort((a, b) => sortKey(a.title).localeCompare(sortKey(b.title)))
  }, [tracksById, mainArtist, kind, name])

  const ids = tracks.map((t) => t.id)
  const total = tracks.reduce((s, t) => s + (t.duration ?? 0), 0)

  return (
    <div>
      <Header title={name} back />
      <div className="flex flex-col items-center px-4 pt-2 pb-1 text-center">
        <Collage
          tracks={tracks}
          className="h-44 w-44 shadow-xl shadow-black/50"
          rounded={kind === 'artist' ? 'rounded-full' : 'rounded-xl'}
        />
        <h2 className="mt-4 text-[22px] font-bold">{name}</h2>
        <p className="text-[13px] text-muted">
          {plural(tracks.length, 'song')} · {formatTime(total)}
        </p>
      </div>
      <PlayButtons
        disabled={!ids.length}
        onPlay={() => playList(ids, 0, { shuffle: false })}
        onShuffle={() => playList(ids, undefined, { shuffle: true })}
      />
      <TrackList tracks={tracks} showArtist={kind !== 'artist'} />
    </div>
  )
}
