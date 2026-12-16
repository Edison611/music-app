import { useEffect, useRef } from 'react'
import { TabBar, Toast } from './components/Chrome'
import { MiniPlayer } from './components/MiniPlayer'
import { NowPlaying } from './components/NowPlaying'
import { FolderPicker } from './screens/FolderPicker'
import { GroupScreen } from './screens/GroupScreen'
import { LibraryScreen } from './screens/LibraryScreen'
import { PlaylistScreen } from './screens/PlaylistScreen'
import { PlaylistsScreen } from './screens/PlaylistsScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { Welcome } from './screens/Welcome'
import { useLibrary } from './store/library'
import { useNav, type View } from './store/nav'

export default function App() {
  const ready = useLibrary((s) => s.ready)
  const account = useLibrary((s) => s.account)
  const folder = useLibrary((s) => s.folder)
  const hasTracks = useLibrary((s) => Object.keys(s.tracks).length > 0)

  if (!ready) return <div className="h-full bg-bg" />

  let body
  if (!account && !hasTracks) body = <Welcome />
  else if (account && !folder) body = <FolderPicker asOnboarding />
  else body = <Shell />

  return (
    <>
      {body}
      <Toast />
    </>
  )
}

function Shell() {
  const tab = useNav((s) => s.tab)
  const stack = useNav((s) => s.stack)
  const top = stack[stack.length - 1]
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo(0, 0)
  }, [tab, stack.length])

  if (top?.type === 'folderPicker') {
    return (
      <div className="h-full">
        <FolderPicker />
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <main ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain pb-4">
        {top ? <ViewFor view={top} /> : tab === 'library' ? <LibraryScreen /> : tab === 'playlists' ? <PlaylistsScreen /> : <SettingsScreen />}
      </main>
      <div className="relative z-20">
        <MiniPlayer />
        <TabBar />
      </div>
      <NowPlaying />
    </div>
  )
}

function ViewFor({ view }: { view: View }) {
  switch (view.type) {
    case 'playlist':
      return <PlaylistScreen key={view.id} id={view.id} />
    case 'artist':
      return <GroupScreen key={view.name} kind="artist" name={view.name} />
    case 'folder':
      return <GroupScreen key={view.path} kind="folder" name={view.path} />
    default:
      return null
  }
}
