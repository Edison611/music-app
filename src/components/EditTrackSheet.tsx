import { useEffect, useMemo, useState } from 'react'
import type { Track } from '../lib/db'
import { useLibrary } from '../store/library'
import { toast } from '../store/toast'
import { Sheet } from './Sheet'

const input =
  'w-full rounded-xl bg-surface-2 px-4 py-3 text-[16px] outline-none placeholder:text-white/30 focus:ring-2 focus:ring-accent/60'

/** Change a song's artist(s) and title. Saved as an override; the file in Drive is untouched. */
export function EditTrackSheet({ track, onClose }: { track: Track | null; onClose(): void }) {
  const editTrack = useLibrary((s) => s.editTrack)
  const resetTrack = useLibrary((s) => s.resetTrack)
  const edited = useLibrary((s) => (track ? s.editedIds.has(track.id) : false))
  const tracks = useLibrary((s) => s.tracks)
  const [artist, setArtist] = useState('')
  const [title, setTitle] = useState('')

  useEffect(() => {
    if (track) {
      setArtist(track.artist === 'Unknown Artist' ? '' : track.artist)
      setTitle(track.title)
    }
  }, [track])

  // Existing artist names for autocomplete, so new entries match ("K/DA", not "kda").
  const names = useMemo(
    () => [...new Set(Object.values(tracks).map((t) => t.artist))].filter((a) => a !== 'Unknown Artist').sort(),
    [tracks],
  )

  const save = async () => {
    if (!track) return
    await editTrack(track.id, { artist: artist.trim() || 'Unknown Artist', title })
    toast('Song info saved')
    onClose()
  }

  return (
    <Sheet open={!!track} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
        className="px-2 pb-2"
      >
        <h2 className="pb-4 text-lg font-semibold">Edit song info</h2>
        <label className="mb-1 block px-1 text-[13px] text-muted">Artist</label>
        <input
          value={artist}
          onChange={(e) => setArtist(e.target.value)}
          placeholder="Artist"
          list="tunes-artist-names"
          autoCapitalize="words"
          className={input}
        />
        <datalist id="tunes-artist-names">
          {names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <p className="px-1 pt-1.5 text-[12px] text-white/40">
          Add more artists with commas, e.g. “Alan Walker, Sorana”. The first one is the main artist.
        </p>
        <label className="mt-4 mb-1 block px-1 text-[13px] text-muted">Title</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" className={input} />
        <div className="mt-5 flex gap-3">
          <button type="button" onClick={onClose} className="press flex-1 rounded-full bg-surface-2 py-3 font-medium">
            Cancel
          </button>
          <button type="submit" className="press flex-1 rounded-full bg-accent py-3 font-semibold text-black">
            Save
          </button>
        </div>
        {edited && (
          <button
            type="button"
            onClick={() => {
              if (!track) return
              void resetTrack(track.id).then(() => toast('Restored the original song info'))
              onClose()
            }}
            className="mt-3 w-full py-2 text-[14px] text-white/55"
          >
            Restore original info
          </button>
        )}
      </form>
    </Sheet>
  )
}
