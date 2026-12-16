import { create } from 'zustand'

export type Tab = 'library' | 'playlists' | 'settings'
export type View =
  | { type: 'playlist'; id: string }
  | { type: 'artist'; name: string }
  | { type: 'folder'; path: string }
  | { type: 'folderPicker' }

interface NavState {
  tab: Tab
  stack: View[]
  nowPlayingOpen: boolean
  setTab(tab: Tab): void
  push(v: View): void
  pop(): void
  setNowPlaying(open: boolean): void
}

export const useNav = create<NavState>()((set) => ({
  tab: 'library',
  stack: [],
  nowPlayingOpen: false,
  setTab: (tab) => set({ tab, stack: [] }),
  push: (v) => set((s) => ({ stack: [...s.stack, v] })),
  pop: () => set((s) => ({ stack: s.stack.slice(0, -1) })),
  setNowPlaying: (nowPlayingOpen) => set({ nowPlayingOpen }),
}))
