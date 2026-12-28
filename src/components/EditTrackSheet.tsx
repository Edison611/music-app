import { Check, ChevronDown, Plus, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { cn } from '../lib/cn'
import type { Track } from '../lib/db'
import { plural, sortKey } from '../lib/parse'
import { useLibrary, useMainArtists } from '../store/library'
import { toast } from '../store/toast'
import { Sheet } from './Sheet'

const input =
  'w-full rounded-xl bg-surface-2 px-4 py-3 text-[16px] outline-none placeholder:text-white/30 focus:ring-2 focus:ring-accent/60'

/** Change a song's artist(s) and title. Saved as an override; the file in Drive is untouched. */
export function EditTrackSheet({ track, onClose }: { track: Track | null; onClose(): void }) {
  const editTrack = useLibrary((s) => s.editTrack)
  const resetTrack = useLibrary((s) => s.resetTrack)
  const edited = useLibrary((s) => (track ? s.editedIds.has(track.id) : false))
  const [artist, setArtist] = useState('')
  const [title, setTitle] = useState('')

  useEffect(() => {
    if (track) {
      setArtist(track.artist === 'Unknown Artist' ? '' : track.artist)
      setTitle(track.title)
    }
  }, [track])

  const save = async () => {
    if (!track) return
    const cleaned = artist
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .join(', ')
    await editTrack(track.id, { artist: cleaned || 'Unknown Artist', title })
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
        <ArtistPicker value={artist} onChange={setArtist} />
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

/**
 * Text box with a dropdown of the library's artists. Typing filters the list; a
 * name that isn't in it can be added as a new artist. "A, B" is supported: the
 * dropdown works on the name after the last comma.
 */
function ArtistPicker({ value, onChange }: { value: string; onChange(v: string): void }) {
  const mainArtist = useMainArtists()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLInputElement>(null)

  // Main artists (spelling variants already merged) with song counts, most songs first.
  const artists = useMemo(() => {
    const counts = new Map<string, number>()
    for (const name of mainArtist.values()) if (name !== 'Unknown Artist') counts.set(name, (counts.get(name) ?? 0) + 1)
    return [...counts].sort((a, b) => b[1] - a[1] || sortKey(a[0]).localeCompare(sortKey(b[0])))
  }, [mainArtist])

  const cut = value.lastIndexOf(',')
  const head = cut >= 0 ? `${value.slice(0, cut + 1).trimEnd()} ` : ''
  const current = (cut >= 0 ? value.slice(cut + 1) : value).trim()
  const q = sortKey(current)

  const matches = useMemo(() => {
    if (!q) return artists
    const starts = artists.filter(([n]) => sortKey(n).startsWith(q))
    const contains = artists.filter(([n]) => !sortKey(n).startsWith(q) && sortKey(n).includes(q))
    return [...starts, ...contains]
  }, [artists, q])
  const exact = matches.some(([n]) => sortKey(n) === q)

  const pick = (name: string) => {
    onChange(head + name)
    setOpen(false)
  }

  // preventDefault on pointer-down keeps the input focused, so tapping a row doesn't blur and close the list first.
  const keepFocus = (e: PointerEvent) => e.preventDefault()

  return (
    <div>
      <div className="relative">
        <input
          ref={ref}
          value={value}
          onChange={(e) => {
            onChange(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          placeholder="Choose or type an artist"
          autoCapitalize="words"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className={cn(input, 'pr-20')}
        />
        <div className="absolute inset-y-0 right-2 flex items-center">
          {value && (
            <button
              type="button"
              aria-label="Clear artist"
              onPointerDown={keepFocus}
              onClick={() => {
                onChange('')
                setOpen(true)
                ref.current?.focus()
              }}
              className="p-2 text-white/40"
            >
              <X size={18} />
            </button>
          )}
          <button
            type="button"
            aria-label={open ? 'Hide artists' : 'Show artists'}
            onPointerDown={keepFocus}
            onClick={() => {
              if (open) ref.current?.blur()
              else ref.current?.focus()
            }}
            className="p-2 text-white/60"
          >
            <ChevronDown size={20} className={cn('transition-transform', open && 'rotate-180')} />
          </button>
        </div>
      </div>

      {open && (
        <ul className="mt-2 max-h-60 overflow-y-auto rounded-xl bg-surface-2 py-1" onPointerDown={keepFocus}>
          {current && !exact && (
            <li>
              <button
                type="button"
                onClick={() => pick(current)}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left active:bg-white/5"
              >
                <Plus size={18} className="shrink-0 text-accent" />
                <span className="min-w-0 truncate text-[15px]">
                  New artist “<span className="font-medium">{current}</span>”
                </span>
              </button>
            </li>
          )}
          {matches.map(([name, n]) => (
            <li key={name}>
              <button
                type="button"
                onClick={() => pick(name)}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left active:bg-white/5"
              >
                <span className="min-w-0 flex-1 truncate text-[15px]">{name}</span>
                <span className="shrink-0 text-[12px] text-white/40">{plural(n, 'song')}</span>
                {sortKey(name) === q && <Check size={16} className="shrink-0 text-accent" />}
              </button>
            </li>
          ))}
          {!matches.length && !current && <li className="px-4 py-3 text-[14px] text-white/40">No artists yet</li>}
        </ul>
      )}
      <p className="px-1 pt-1.5 text-[12px] text-white/40">
        Add more artists with commas, e.g. “Alan Walker, Sorana”. The first one is the main artist.
      </p>
    </div>
  )
}
