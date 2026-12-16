import { ChevronRight, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Collage } from '../components/Artwork'
import { Header } from '../components/Chrome'
import { NameDialog } from '../components/NameDialog'
import { useLibrary } from '../store/library'
import { useNav } from '../store/nav'

export function PlaylistsScreen() {
  const playlists = useLibrary((s) => s.playlists)
  const tracks = useLibrary((s) => s.tracks)
  const createPlaylist = useLibrary((s) => s.createPlaylist)
  const push = useNav((s) => s.push)
  const [naming, setNaming] = useState(false)

  const list = useMemo(() => Object.values(playlists).sort((a, b) => b.updatedAt - a.updatedAt), [playlists])

  return (
    <div>
      <Header
        title="Playlists"
        right={
          <button aria-label="New playlist" onClick={() => setNaming(true)} className="press p-2">
            <Plus size={26} />
          </button>
        }
      />
      {list.length === 0 && (
        <div className="px-8 py-16 text-center">
          <p className="text-[15px] text-white/55">No playlists yet</p>
          <button
            onClick={() => setNaming(true)}
            className="press mt-5 rounded-full bg-accent px-6 py-2.5 font-semibold text-black"
          >
            Create playlist
          </button>
        </div>
      )}
      <ul className="pt-1">
        {list.map((p) => {
          const ts = p.trackIds.map((id) => tracks[id]).filter(Boolean)
          return (
            <li key={p.id} className="row">
              <button
                onClick={() => push({ type: 'playlist', id: p.id })}
                className="flex w-full items-center gap-3 px-4 py-2 text-left active:bg-white/5"
              >
                <Collage tracks={ts} className="h-14 w-14" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-medium">{p.name}</div>
                  <div className="text-[13px] text-muted">
                    {ts.length} song{ts.length === 1 ? '' : 's'}
                  </div>
                </div>
                <ChevronRight size={18} className="text-white/30" />
              </button>
            </li>
          )
        })}
      </ul>
      <NameDialog
        open={naming}
        title="New playlist"
        confirm="Create"
        onClose={() => setNaming(false)}
        onSubmit={(name) => {
          const id = createPlaylist(name)
          setNaming(false)
          push({ type: 'playlist', id })
        }}
      />
    </div>
  )
}
