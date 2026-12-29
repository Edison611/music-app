import { db, kvGet, kvSet, type Listen, type ListenEnd, type ListenSource } from './db'
import { listAppDataFiles, readAppDataJson, writeAppDataFile } from './drive'

/**
 * Listening history. Each listen of a song is one record in IndexedDB ('listens'),
 * backed up to Drive's hidden appDataFolder as one file per month (listens-YYYY-MM.json),
 * so a month's file stays small and only months with new listens get re-uploaded.
 */

const FILE_PREFIX = 'listens-'
const DIRTY_KEY = 'listensDirty'
const SEEN_KEY = 'listensSeen'

interface ListensFile {
  version: 1
  month: string
  listens: Listen[]
}

const monthOf = (t: number) => new Date(t).toISOString().slice(0, 7) // UTC, so every device agrees
const fileName = (month: string) => `${FILE_PREFIX}${month}.json`

/** Spotify's rule: a play counts after 30 s, or half the song if it's shorter than a minute. */
export const countsAsPlay = (listenedMs: number, durationMs?: number) =>
  listenedMs >= Math.min(30_000, durationMs ? durationMs / 2 : 30_000)

// ---------- local writes (serialised so the dirty list never loses an id) ----------

let chain: Promise<unknown> = Promise.resolve()
const serial = <T>(fn: () => Promise<T>): Promise<T> => {
  const p = chain.then(fn)
  chain = p.catch(() => {})
  return p
}

/** Ids of listens not yet uploaded to Drive. */
const loadDirty = async () => new Set((await kvGet<string[]>(DIRTY_KEY)) ?? [])
const saveDirty = (ids: Set<string>) => kvSet(DIRTY_KEY, [...ids])

export function saveListen(l: Listen) {
  return serial(async () => {
    await (await db()).put('listens', l)
    const ids = await loadDirty()
    if (!ids.has(l.id)) {
      ids.add(l.id)
      await saveDirty(ids)
    }
  }).catch((e) => console.warn('saving listen failed', e))
}

// ---------- live recording, driven by the audio element in store/player.ts ----------

export interface ListenStart {
  trackId: string
  title: string
  artist: string
  album?: string
  durationMs?: number
  source: ListenSource
  shuffle: boolean
}

/** Saved once at least this much has played, so a song that's loaded but never played leaves no trace. */
const MIN_SAVE_MS = 1000
const SAVE_EVERY_MS = 15_000

let cur: (Listen & { savedAtMs: number }) | null = null
let lastPos = 0
let lastWall = 0
let ticking = false

export function startListen(s: ListenStart, position: number) {
  if (cur) finishListen('switched')
  cur = {
    id: crypto.randomUUID(),
    ...s,
    startedAt: Date.now(),
    listenedMs: 0,
    counted: false,
    end: 'stopped',
    savedAtMs: 0,
  }
  resetClock(position, false)
}

export const hasListen = (trackId: string) => cur?.trackId === trackId

/**
 * Called on timeupdate/pause/ended with the element's currentTime. Only forward
 * progress no faster than the wall clock counts, so seeks and pauses add nothing.
 */
export function tickListen(position: number) {
  if (!cur || !ticking) return
  const now = Date.now()
  const delta = (position - lastPos) * 1000
  if (delta > 0 && delta <= now - lastWall + 500) cur.listenedMs += delta
  lastPos = position
  lastWall = now
  if (cur.listenedMs - cur.savedAtMs >= SAVE_EVERY_MS) flushListen()
}

/** Playback started/stopped, or the position jumped (seek): restart the clock without counting the gap. */
export function resetClock(position: number, playing: boolean) {
  lastPos = position
  lastWall = Date.now()
  ticking = playing
}

/** Write the in-progress listen (e.g. on pause or when the app is backgrounded). */
export function flushListen() {
  if (!cur || cur.listenedMs < MIN_SAVE_MS) return
  cur.savedAtMs = cur.listenedMs
  const { savedAtMs: _, ...l } = cur
  void saveListen({ ...l, listenedMs: Math.round(l.listenedMs), counted: countsAsPlay(l.listenedMs, l.durationMs) })
}

export function finishListen(end: ListenEnd) {
  if (!cur) return
  cur.end = end
  flushListen()
  cur = null
  ticking = false
}

// ---------- Drive backup ----------

let syncing: Promise<void> | null = null

/** Pull other devices' new listens, then upload months that have unsent ones. Needs a signed-in account. */
export function syncListens(): Promise<void> {
  syncing ??= serial(runSync).finally(() => {
    syncing = null
  })
  return syncing
}

async function runSync() {
  const d = await db()
  const pending = await loadDirty()
  const seen = (await kvGet<Record<string, string>>(SEEN_KEY)) ?? {}
  const remote = await listAppDataFiles(FILE_PREFIX)
  const remoteByName = new Map(remote.map((f) => [f.name, f]))
  const contents = new Map<string, Listen[]>()

  // Pull: only files changed since we last read or wrote them.
  for (const f of remote) {
    if (f.modifiedTime && seen[f.name] === f.modifiedTime) continue
    const file = await readAppDataJson<ListensFile>(f.id)
    contents.set(f.name, file.listens)
    const tx = d.transaction('listens', 'readwrite')
    await Promise.all([...file.listens.filter((l) => !pending.has(l.id)).map((l) => tx.store.put(l)), tx.done])
    if (f.modifiedTime) seen[f.name] = f.modifiedTime
  }
  await kvSet(SEEN_KEY, seen)

  // Push: merge this device's unsent listens into each month's file.
  const local = (await Promise.all([...pending].map((id) => d.get('listens', id)))).filter((l): l is Listen => !!l)
  for (const id of pending) if (!local.some((l) => l.id === id)) pending.delete(id)
  const byMonth = new Map<string, Listen[]>()
  for (const l of local) {
    const m = monthOf(l.startedAt)
    byMonth.set(m, [...(byMonth.get(m) ?? []), l])
  }

  for (const [month, mine] of byMonth) {
    const name = fileName(month)
    const existing = remoteByName.get(name)
    const theirs = contents.get(name) ?? (existing ? (await readAppDataJson<ListensFile>(existing.id)).listens : [])
    const merged = new Map(theirs.map((l) => [l.id, l]))
    for (const l of mine) merged.set(l.id, l)
    const body: ListensFile = {
      version: 1,
      month,
      listens: [...merged.values()].sort((a, b) => a.startedAt - b.startedAt),
    }
    const res = await writeAppDataFile(name, body, existing?.id)
    if (res.modifiedTime) seen[name] = res.modifiedTime
    // Saves queue behind this sync (serial), so anything that changes later is re-marked unsent.
    for (const l of mine) pending.delete(l.id)
    await kvSet(SEEN_KEY, seen)
    await saveDirty(pending)
  }
  await saveDirty(pending)
}
