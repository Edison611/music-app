import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { plural } from '../lib/parse'
import { useLibrary } from '../store/library'
import { toast } from '../store/toast'
import { Collage } from './Artwork'
import { NameDialog } from './NameDialog'
import { Sheet } from './Sheet'

export function AddToPlaylistSheet({ trackIds, onClose }: { trackIds: string[] | null; onClose(): void }) {
  const playlists = useLibrary((s) => s.playlists)
  const tracks = useLibrary((s) => s.tracks)
  const addToPlaylist = useLibrary((s) => s.addToPlaylist)
  const createPlaylist = useLibrary((s) => s.createPlaylist)
  const [naming, setNaming] = useState(false)

  const list = useMemo(() => Object.values(playlists).sort((a, b) => b.updatedAt - a.updatedAt), [playlists])

  const add = (id: string, name: string) => {
    if (!trackIds) return
    addToPlaylist(id, trackIds)
    toast(`Added to ${name}`)
    onClose()
  }

  return (
    <>
      <Sheet open={!!trackIds && !naming} onClose={onClose}>
        <h2 className="px-2 pb-3 text-lg font-semibold">Add to playlist</h2>
        <button onClick={() => setNaming(true)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 active:bg-white/5">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-surface-2">
            <Plus size={22} />
          </div>
          <span className="text-[15px]">New playlist</span>
        </button>
        {list.map((p) => (
          <button
            key={p.id}
            onClick={() => add(p.id, p.name)}
            className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left active:bg-white/5"
          >
            <Collage tracks={p.trackIds.map((id) => tracks[id]).filter(Boolean)} className="h-12 w-12" />
            <div className="min-w-0">
              <div className="truncate text-[15px]">{p.name}</div>
              <div className="text-[13px] text-muted">{plural(p.trackIds.length, 'song')}</div>
            </div>
          </button>
        ))}
        <div className="h-2" />
      </Sheet>
      <NameDialog
        open={naming}
        title="New playlist"
        confirm="Create"
        onClose={() => {
          setNaming(false)
          onClose()
        }}
        onSubmit={(name) => {
          const id = createPlaylist(name, trackIds ?? [])
          toast(`Added to ${useLibrary.getState().playlists[id]?.name ?? name}`)
          setNaming(false)
          onClose()
        }}
      />
    </>
  )
}
