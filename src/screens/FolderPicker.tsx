import { ChevronRight, Folder, LoaderCircle, Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Header } from '../components/Chrome'
import { listFolders, searchFolders, type DriveFile } from '../lib/drive'
import { useLibrary } from '../store/library'
import { useNav } from '../store/nav'

interface Crumb {
  id: string
  name: string
}

export function FolderPicker({ asOnboarding }: { asOnboarding?: boolean }) {
  const setFolder = useLibrary((s) => s.setFolder)
  const current = useLibrary((s) => s.folder)
  const pop = useNav((s) => s.pop)
  const [path, setPath] = useState<Crumb[]>([{ id: 'root', name: 'My Drive' }])
  const [folders, setFolders] = useState<DriveFile[] | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const here = path[path.length - 1]

  useEffect(() => {
    let alive = true
    setFolders(null)
    setError(null)
    const q = query.trim()
    const t = setTimeout(
      () => {
        ;(q ? searchFolders(q) : listFolders(here.id))
          .then((f) => alive && setFolders(f))
          .catch((e: Error) => alive && setError(e.message))
      },
      q ? 300 : 0,
    )
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [here.id, query])

  const choose = async (f: Crumb) => {
    if (!asOnboarding) pop()
    await setFolder(f)
  }

  return (
    <div className="flex h-full flex-col">
      <Header title={asOnboarding ? 'Choose your music folder' : 'Music folder'} back={!asOnboarding} />
      <div className="px-4 pb-2">
        {asOnboarding && (
          <p className="pb-3 text-[14px] text-muted">
            Pick the Google Drive folder that holds your songs. Sub-folders are included.
          </p>
        )}
        <div className="flex items-center gap-2 rounded-xl bg-surface px-3 py-2.5">
          <Search size={18} className="text-white/40" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search folders"
            className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-white/35"
          />
          {query && (
            <button aria-label="Clear" onClick={() => setQuery('')}>
              <X size={18} className="text-white/50" />
            </button>
          )}
        </div>
        {!query && (
          <div className="scrollbar-none mt-3 flex items-center gap-1 overflow-x-auto text-[14px] whitespace-nowrap">
            {path.map((c, i) => (
              <span key={c.id} className="flex items-center gap-1">
                {i > 0 && <ChevronRight size={14} className="text-white/30" />}
                <button
                  onClick={() => setPath(path.slice(0, i + 1))}
                  className={i === path.length - 1 ? 'font-semibold' : 'text-white/55'}
                >
                  {c.name}
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {error && <p className="px-4 py-6 text-center text-[14px] text-red-300">{error}</p>}
        {!folders && !error && (
          <div className="flex justify-center py-10">
            <LoaderCircle className="animate-spin text-white/40" />
          </div>
        )}
        {folders?.length === 0 && (
          <p className="px-4 py-10 text-center text-[14px] text-white/45">
            {query ? 'No folders found' : 'No sub-folders here'}
          </p>
        )}
        {folders?.map((f) => (
          <div key={f.id} className="row flex items-center gap-3 px-4 py-1.5 active:bg-white/5">
            <button
              onClick={() => {
                setQuery('')
                setPath(query ? [{ id: 'root', name: 'My Drive' }, f] : [...path, f])
              }}
              className="flex min-w-0 flex-1 items-center gap-3 py-1.5 text-left"
            >
              <Folder size={22} className="shrink-0 text-accent" fill="currentColor" fillOpacity={0.2} />
              <span className="truncate text-[15px]">{f.name}</span>
            </button>
            <button
              onClick={() => void choose({ id: f.id, name: f.name })}
              className="press rounded-full bg-surface-2 px-3.5 py-1.5 text-[13px] font-semibold"
            >
              {current?.id === f.id ? 'Current' : 'Use'}
            </button>
          </div>
        ))}
      </div>

      {here.id !== 'root' && !query && (
        <div className="pb-safe border-t border-white/5 px-4 pt-3">
          <button
            onClick={() => void choose(here)}
            className="press w-full truncate rounded-full bg-accent py-3.5 font-semibold text-black"
          >
            Use “{here.name}”
          </button>
        </div>
      )}
    </div>
  )
}
