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

/**
 * Binary payloads are stored as ArrayBuffers, not Blobs: WebKit (incl. some
 * iOS versions) fails with "Error preparing Blob/File data to be stored".
 */
interface StoredBinary {
  data: ArrayBuffer
  type: string
}

interface Schema extends DBSchema {
  tracks: { key: string; value: Track }
  audio: { key: string; value: StoredBinary }
  art: { key: string; value: StoredBinary }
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

const toStored = async (b: Blob): Promise<StoredBinary> => ({ data: await b.arrayBuffer(), type: b.type })
const toBlob = (s: StoredBinary | undefined) => (s ? new Blob([s.data], { type: s.type }) : undefined)

export async function saveTrack(track: Track, audio: Blob, art: Blob | null) {
  // Read the bytes before opening the transaction: awaiting non-IDB work inside it auto-commits it.
  const [audioData, artData] = await Promise.all([toStored(audio), art ? toStored(art) : null])
  const tx = (await db()).transaction(['tracks', 'audio', 'art'], 'readwrite')
  await Promise.all([
    tx.objectStore('audio').put(audioData, track.id),
    artData ? tx.objectStore('art').put(artData, track.id) : tx.objectStore('art').delete(track.id),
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
  return toBlob(await (await db()).get('audio', id))
}

export async function getArt(id: string) {
  return toBlob(await (await db()).get('art', id))
}
