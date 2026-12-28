import { create } from 'zustand'
import { SignedOutError, signOut as authSignOut } from '../lib/auth'
import { clearAll, db, deleteTracks, kvGet, kvSet, saveTrack, type Playlist, type Track } from '../lib/db'
import {
  downloadFile,
  findAppDataFile,
  getUser,
  listAudioRecursive,
  readAppDataJson,
  writeAppDataJson,
  type DriveUser,
} from '../lib/drive'
import { mainArtists } from '../lib/artists'
import { extractMetadata } from '../lib/metadata'
import { toast } from './toast'

export interface Folder {
  id: string
  name: string
}

export interface SyncState {
  phase: 'idle' | 'listing' | 'downloading' | 'error'
  done: number
  total: number
  failed: number
  current?: string
  error?: string
  lastSyncedAt?: number
}

interface PlaylistMeta {
  updatedAt: number
  dirty: boolean
  remoteId?: string
}

interface PlaylistFile {
  version: 1
  updatedAt: number
  playlists: Playlist[]
}

interface LibraryState {
  ready: boolean
  account: DriveUser | null
  folder: Folder | null
  needsReauth: boolean
  tracks: Record<string, Track>
  playlists: Record<string, Playlist>
  sync: SyncState
  init(): Promise<void>
  setFolder(folder: Folder): Promise<void>
  syncNow(): Promise<void>
  signOut(keepDownloads: boolean): Promise<void>
  createPlaylist(name: string, trackIds?: string[]): string
  renamePlaylist(id: string, name: string): void
  deletePlaylist(id: string): void
  addToPlaylist(id: string, trackIds: string[]): void
  removeFromPlaylist(id: string, index: number): void
  moveInPlaylist(id: string, from: number, to: number): void
}

const PLAYLIST_FILE = 'playlists.json'
const AUTO_SYNC_AFTER_MS = 10 * 60_000

let syncPromise: Promise<void> | null = null
let pushTimer: ReturnType<typeof setTimeout> | undefined

export const useLibrary = create<LibraryState>()((set, get) => {
  const patchSync = (p: Partial<SyncState>) => set((s) => ({ sync: { ...s.sync, ...p } }))

  const handleError = (e: unknown) => {
    if (e instanceof SignedOutError) {
      set({ needsReauth: true })
      patchSync({ phase: 'idle', current: undefined })
      return
    }
    const msg = e instanceof Error ? e.message : String(e)
    patchSync({ phase: 'error', error: msg, current: undefined })
  }

  // ---------- playlists ----------

  const persistPlaylists = async (playlists: Record<string, Playlist>, changed: Playlist[], deleted: string[]) => {
    const tx = (await db()).transaction('playlists', 'readwrite')
    await Promise.all([
      ...changed.map((p) => tx.store.put(p)),
      ...deleted.map((id) => tx.store.delete(id)),
      tx.done,
    ])
    const meta = (await kvGet<PlaylistMeta>('playlistMeta')) ?? { updatedAt: 0, dirty: false }
    await kvSet('playlistMeta', { ...meta, updatedAt: Date.now(), dirty: true })
    set({ playlists })
    clearTimeout(pushTimer)
    pushTimer = setTimeout(() => void syncPlaylists().catch(() => {}), 2000)
  }

  const mutatePlaylist = (id: string, fn: (p: Playlist) => Playlist | null) => {
    const cur = get().playlists[id]
    if (!cur) return
    const next = fn(cur)
    const playlists = { ...get().playlists }
    if (next) {
      playlists[id] = { ...next, updatedAt: Date.now() }
      void persistPlaylists(playlists, [playlists[id]], [])
    } else {
      delete playlists[id]
      void persistPlaylists(playlists, [], [id])
    }
  }

  /** Last-writer-wins sync of the whole playlist set via Drive's hidden appDataFolder. */
  const syncPlaylists = async () => {
    if (!get().account || !navigator.onLine) return
    const meta = (await kvGet<PlaylistMeta>('playlistMeta')) ?? { updatedAt: 0, dirty: false }
    const remoteFile = await findAppDataFile(PLAYLIST_FILE)
    const remote = remoteFile ? await readAppDataJson<PlaylistFile>(remoteFile.id).catch(() => null) : null

    if (remote && remote.updatedAt > meta.updatedAt) {
      const tx = (await db()).transaction('playlists', 'readwrite')
      await tx.store.clear()
      await Promise.all([...remote.playlists.map((p) => tx.store.put(p)), tx.done])
      await kvSet('playlistMeta', { updatedAt: remote.updatedAt, dirty: false, remoteId: remoteFile!.id })
      set({ playlists: Object.fromEntries(remote.playlists.map((p) => [p.id, p])) })
    } else if (meta.dirty || !remote) {
      const body: PlaylistFile = { version: 1, updatedAt: meta.updatedAt || Date.now(), playlists: Object.values(get().playlists) }
      const remoteId = await writeAppDataJson(PLAYLIST_FILE, body, remoteFile?.id)
      await kvSet('playlistMeta', { updatedAt: body.updatedAt, dirty: false, remoteId })
    }
  }

  // ---------- library sync ----------

  const runSync = async () => {
    const { folder, account } = get()
    if (!folder || !account) return
    if (!navigator.onLine) return
    navigator.storage?.persist?.().catch(() => {})

    patchSync({ phase: 'listing', done: 0, total: 0, failed: 0, error: undefined, current: undefined })
    const remote = await listAudioRecursive(folder.id)
    const local = get().tracks
    const remoteIds = new Set(remote.map((f) => f.id))

    // Removed from Drive → remove locally.
    const gone = Object.keys(local).filter((id) => !remoteIds.has(id))
    if (gone.length) {
      await deleteTracks(gone)
      set((s) => {
        const tracks = { ...s.tracks }
        for (const id of gone) delete tracks[id]
        return { tracks }
      })
    }

    // Renamed/moved (same content) → just update fields.
    for (const f of remote) {
      const t = local[f.id]
      if (t && (t.fileName !== f.name || t.folder !== f.folder) && t.md5 === f.md5Checksum) {
        const updated = { ...t, fileName: f.name, folder: f.folder }
        await (await db()).put('tracks', updated)
        set((s) => ({ tracks: { ...s.tracks, [f.id]: updated } }))
      }
    }

    const todo = remote.filter((f) => {
      const t = local[f.id]
      if (!t) return true
      return f.md5Checksum ? t.md5 !== f.md5Checksum : t.modifiedTime !== f.modifiedTime
    })

    patchSync({ phase: 'downloading', total: todo.length, done: 0 })
    let next = 0
    const worker = async () => {
      while (next < todo.length) {
        const f = todo[next++]
        patchSync({ current: f.name })
        try {
          const blob = await downloadFile(f.id)
          const meta = await extractMetadata(blob, f.name)
          const track: Track = {
            id: f.id,
            fileName: f.name,
            title: meta.title,
            artist: meta.artist,
            album: meta.album,
            duration: meta.duration,
            mimeType: blob.type || f.mimeType,
            size: f.size ? Number(f.size) : blob.size,
            md5: f.md5Checksum,
            modifiedTime: f.modifiedTime,
            folder: f.folder,
            addedAt: get().tracks[f.id]?.addedAt ?? Date.now(),
            hasArt: !!meta.art,
          }
          await saveTrack(track, blob, meta.art)
          set((s) => ({ tracks: { ...s.tracks, [track.id]: track } }))
        } catch (e) {
          if (e instanceof SignedOutError) throw e
          console.error('download failed', f.name, e)
          patchSync({ failed: get().sync.failed + 1 })
        }
        patchSync({ done: get().sync.done + 1 })
      }
    }
    // Two parallel downloads: fast enough, gentle on iPhone memory.
    await Promise.all([worker(), worker()])

    await syncPlaylists().catch((e) => console.warn('playlist sync failed', e))

    const lastSyncedAt = Date.now()
    await kvSet('lastSyncedAt', lastSyncedAt)
    const { failed } = get().sync
    patchSync({ phase: 'idle', current: undefined, lastSyncedAt })
    if (failed) toast(`${failed} song${failed > 1 ? 's' : ''} failed to download. They'll retry next sync.`)
    else if (todo.length) toast(`Added ${todo.length} song${todo.length > 1 ? 's' : ''}`)
  }

  const syncNow = () => {
    syncPromise ??= runSync()
      .catch(handleError)
      .finally(() => {
        syncPromise = null
      })
    return syncPromise
  }

  return {
    ready: false,
    account: null,
    folder: null,
    needsReauth: false,
    tracks: {},
    playlists: {},
    sync: { phase: 'idle', done: 0, total: 0, failed: 0 },

    async init() {
      const d = await db()
      const [tracks, playlists, account, folder, lastSyncedAt] = await Promise.all([
        d.getAll('tracks'),
        d.getAll('playlists'),
        kvGet<DriveUser>('account'),
        kvGet<Folder>('folder'),
        kvGet<number>('lastSyncedAt'),
      ])
      set({
        ready: true,
        tracks: Object.fromEntries(tracks.map((t) => [t.id, t])),
        playlists: Object.fromEntries(playlists.map((p) => [p.id, p])),
        account: account ?? null,
        folder: folder ?? null,
        sync: { ...get().sync, lastSyncedAt },
      })

      // Returning from the OAuth redirect.
      const params = new URLSearchParams(location.search)
      const authError = params.get('auth_error')
      const signedIn = params.has('signed_in')
      if (authError || signedIn) history.replaceState(null, '', '/')
      if (authError) toast(authError)
      if (signedIn) {
        try {
          const user = await getUser()
          const prev = get().account
          // Different Google account → drop the previous account's library.
          if (prev && prev.emailAddress !== user.emailAddress) {
            await clearAll()
            set({ tracks: {}, playlists: {}, folder: null })
          }
          await kvSet('account', user)
          set({ account: user, needsReauth: false })
        } catch (e) {
          handleError(e)
        }
      }

      const maybeSync = () => {
        const last = get().sync.lastSyncedAt ?? 0
        if (Date.now() - last > AUTO_SYNC_AFTER_MS) void syncNow()
      }
      window.addEventListener('online', () => void syncNow())
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') maybeSync()
      })
      if (get().folder) void syncNow()
    },

    async setFolder(folder) {
      await kvSet('folder', folder)
      set({ folder })
      await syncNow()
    },

    syncNow,

    async signOut(keepDownloads) {
      await authSignOut()
      if (keepDownloads) {
        await kvSet('account', null)
        set({ account: null, needsReauth: false })
      } else {
        await clearAll()
        set({ account: null, folder: null, tracks: {}, playlists: {}, needsReauth: false })
      }
    },

    createPlaylist(name, trackIds = []) {
      const now = Date.now()
      const p: Playlist = { id: crypto.randomUUID(), name: name.trim() || 'New Playlist', trackIds, createdAt: now, updatedAt: now }
      const playlists = { ...get().playlists, [p.id]: p }
      void persistPlaylists(playlists, [p], [])
      return p.id
    },
    renamePlaylist: (id, name) => mutatePlaylist(id, (p) => ({ ...p, name: name.trim() || p.name })),
    deletePlaylist: (id) => mutatePlaylist(id, () => null),
    addToPlaylist: (id, ids) => mutatePlaylist(id, (p) => ({ ...p, trackIds: [...p.trackIds, ...ids] })),
    removeFromPlaylist: (id, index) =>
      mutatePlaylist(id, (p) => ({ ...p, trackIds: p.trackIds.filter((_, i) => i !== index) })),
    moveInPlaylist: (id, from, to) =>
      mutatePlaylist(id, (p) => {
        const ids = p.trackIds.slice()
        const [x] = ids.splice(from, 1)
        ids.splice(to, 0, x)
        return { ...p, trackIds: ids }
      }),
  }
})


// Main artist per track (spelling variants merged, collabs under the first artist).
// Cached on the tracks object so every screen shares one computation.
let artistCache: { tracks: Record<string, Track>; map: Map<string, string> } | null = null
export function mainArtistMap(tracks: Record<string, Track>): Map<string, string> {
  if (artistCache?.tracks !== tracks) artistCache = { tracks, map: mainArtists(Object.values(tracks)) }
  return artistCache.map
}
export const useMainArtists = () => mainArtistMap(useLibrary((s) => s.tracks))
