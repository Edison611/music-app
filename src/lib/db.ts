import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

export interface Track {
  /** Google Drive file id */
  id: string
  fileName: string
  title: string
  artist: string
  album?: string
  duration?: number
  mimeType: string
  size?: number
  md5?: string
  modifiedTime?: string
  /** Drive sub-folder path relative to the library root ('' for root). */
  folder: string
  addedAt: number
  hasArt: boolean
}

export interface Playlist {
  id: string
  name: string
  trackIds: string[]
  createdAt: number
  updatedAt: number
}

interface Schema extends DBSchema {
  tracks: { key: string; value: Track }
  audio: { key: string; value: Blob }
  art: { key: string; value: Blob }
  playlists: { key: string; value: Playlist }
  kv: { key: string; value: unknown }
}

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null

export function db() {
  dbPromise ??= openDB<Schema>('tunes', 1, {
    upgrade(d) {
      d.createObjectStore('tracks', { keyPath: 'id' })
      d.createObjectStore('audio')
      d.createObjectStore('art')
      d.createObjectStore('playlists', { keyPath: 'id' })
      d.createObjectStore('kv')
    },
  })
  return dbPromise
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await db()).get('kv', key) as Promise<T | undefined>
}

export async function kvSet(key: string, value: unknown) {
  await (await db()).put('kv', value, key)
}

export async function kvDel(key: string) {
  await (await db()).delete('kv', key)
}

export async function saveTrack(track: Track, audio: Blob, art: Blob | null) {
  const tx = (await db()).transaction(['tracks', 'audio', 'art'], 'readwrite')
  await Promise.all([
    tx.objectStore('audio').put(audio, track.id),
    art ? tx.objectStore('art').put(art, track.id) : tx.objectStore('art').delete(track.id),
    tx.objectStore('tracks').put(track),
    tx.done,
  ])
}

export async function deleteTracks(ids: string[]) {
  if (!ids.length) return
  const tx = (await db()).transaction(['tracks', 'audio', 'art'], 'readwrite')
  await Promise.all([
    ...ids.flatMap((id) => [
      tx.objectStore('tracks').delete(id),
      tx.objectStore('audio').delete(id),
      tx.objectStore('art').delete(id),
    ]),
    tx.done,
  ])
}

export async function clearAll() {
  const d = await db()
  const tx = d.transaction(['tracks', 'audio', 'art', 'playlists', 'kv'], 'readwrite')
  await Promise.all([...tx.objectStoreNames].map((n) => tx.objectStore(n).clear()).concat(tx.done))
}

export async function getAudio(id: string) {
  return (await db()).get('audio', id)
}

export async function getArt(id: string) {
  return (await db()).get('art', id)
}
