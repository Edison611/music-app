import { create } from 'zustand'
import { getArtUrl } from '../lib/art'
import { getAudio, type ListenSource } from '../lib/db'
import { shuffled } from '../lib/parse'
import { plog } from '../lib/playlog'
import { finishListen, flushListen, hasListen, resetClock, startListen, tickListen } from '../lib/stats'
import { useLibrary } from './library'
import { useNav } from './nav'
import { toast } from './toast'

export type Repeat = 'off' | 'all' | 'one'

interface PlayerState {
  /** Play order (shuffled when shuffle is on). */
  queue: string[]
  /** Original order of whatever was started (album/playlist/library). */
  context: string[]
  index: number
  shuffle: boolean
  repeat: Repeat
  isPlaying: boolean
  position: number
  duration: number
  /** Where the current context was started from, for listening stats. */
  source: ListenSource
  playList(ids: string[], start?: number, opts?: { shuffle?: boolean }): void
  togglePlay(): void
  next(auto?: boolean): void
  prev(): void
  seek(t: number): void
  jumpTo(index: number): void
  toggleShuffle(): void
  cycleRepeat(): void
  playNext(ids: string[]): void
  addToQueue(ids: string[]): void
  removeFromQueue(index: number): void
}

const STORAGE_KEY = 'tunes.player'

type Persisted = Pick<PlayerState, 'queue' | 'context' | 'index' | 'shuffle' | 'repeat' | 'position' | 'source'>

function loadPersisted(): Partial<Persisted> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Persisted>
  } catch {
    return {}
  }
}

const restored = loadPersisted()

// ---------- audio engine ----------

const audio = new Audio()
audio.preload = 'auto'
audio.setAttribute('playsinline', '')

// Tell iOS this is a music player. With the default ('auto' → ambient), a home-screen app
// paused from the lock screen or by another app often can't resume until it's reopened.
const audioSession = (navigator as Navigator & { audioSession?: { type: string; state?: string } }).audioSession
if (audioSession) {
  try {
    audioSession.type = 'playback'
  } catch {
    /* unsupported */
  }
}

/** Element + page state, for the playback log. */
const st = () =>
  `paused=${audio.paused} t=${audio.currentTime.toFixed(1)} ready=${audio.readyState} net=${audio.networkState} ` +
  `vis=${document.visibilityState} session=${audioSession ? `${audioSession.type}/${audioSession.state ?? '?'}` : 'none'}`

/** play() with the outcome logged; iOS can reject it or resolve without actually playing. */
function tryPlay(reason: string) {
  plog('play()', `${reason} ${st()}`)
  audio.play().then(
    () => plog('play() resolved', reason),
    (e: Error) => plog('play() REJECTED', `${reason} ${e.name}: ${e.message}`),
  )
}

/** Start or continue the current song (never toggles). */
function resume(reason: string) {
  const { queue, index, position } = usePlayer.getState()
  if (!queue.length) return
  unlock()
  if (loadedId !== queue[index]) {
    plog('resume: loading', reason)
    load(queue[index], true, position)
    return
  }
  // In a backgrounded home-screen app, a paused element "plays" with its time stuck and no
  // sound (iOS 18). Reloading the same source rebuilds the pipeline, which does play.
  if (document.visibilityState === 'hidden') reloadAndPlay(reason)
  else tryPlay(reason)
}

/** Re-set the current source and continue from the same position. */
function reloadAndPlay(reason: string) {
  if (!currentUrl || !loadedId) return tryPlay(reason)
  const at = audio.currentTime
  plog('reload + play', `${reason} at ${at.toFixed(1)}`)
  // lastTime 0 until the seek below, so the jump to 0:00 during reload isn't taken for a track end.
  lastTime = 0
  if (!audio.paused) audio.pause()
  audio.src = currentUrl // setting src always reloads, even to the same value
  audio.addEventListener('loadedmetadata', () => setTime(at), { once: true })
  tryPlay(reason)
}

/**
 * iOS closes a home-screen app's audio session when a track plays to its natural end, and
 * won't let a backgrounded app reopen it: the next song loads but stays paused (WebKit bug
 * 261858). So tracks play with loop on and never "end"; the jump back to 0:00 is the end.
 */
/** Last position seen while playing; a jump from near the end back to ~0 that the app didn't make is the loop. */
let lastTime = 0

/** Every seek the app makes goes through here. Setting lastTime first means it never looks like a wrap. */
function setTime(t: number) {
  lastTime = t
  audio.currentTime = t
}

function isWrap(to: number) {
  const from = lastTime
  if (!(from > 3 && to < 1.5 && from - to > 2)) return false
  const d = audio.duration
  return !Number.isFinite(d) || from > d - 30
}

let loadedId: string | null = null
let currentUrl: string | null = null
let prepared: { id: string; url: string } | null = null
let loadToken = 0
let consecutiveErrors = 0
let unlocked = false

/** iOS only lets an element play programmatically after a gesture-initiated play(). */
function unlock() {
  if (unlocked) return
  unlocked = true
  if (!audio.src) {
    audio.loop = false
    audio.src = silentWavUrl()
    audio.play().catch(() => {})
  }
}

function silentWavUrl(): string {
  const n = 800
  const buf = new ArrayBuffer(44 + n * 2)
  const v = new DataView(buf)
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF')
  v.setUint32(4, 36 + n * 2, true)
  str(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, 8000, true)
  v.setUint32(28, 16000, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  str(36, 'data')
  v.setUint32(40, n * 2, true)
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))
}

/** Pre-create the next track's URL so the track end can switch synchronously (matters in background). */
async function prepareNext() {
  const { queue, index, repeat } = usePlayer.getState()
  const nextId = queue[index + 1] ?? (repeat === 'all' ? queue[0] : undefined)
  if (!nextId || prepared?.id === nextId || nextId === loadedId) return
  const blob = await getAudio(nextId)
  if (!blob) return
  if (prepared) URL.revokeObjectURL(prepared.url)
  prepared = { id: nextId, url: URL.createObjectURL(blob) }
}

function load(id: string, autoplay: boolean, startAt = 0) {
  finishListen('switched') // no-op if the track end or Next already closed it
  const token = ++loadToken
  // Switch synchronously when the next track is ready: background timers and IndexedDB reads can be delayed.
  if (prepared?.id === id) {
    const { url } = prepared
    prepared = null
    return apply(id, url, autoplay, startAt)
  }
  void getAudio(id).then((blob) => {
    if (token !== loadToken) return
    if (!blob) {
      // Song was removed from the library; move on.
      consecutiveErrors++
      if (autoplay && consecutiveErrors < usePlayer.getState().queue.length) usePlayer.getState().next(true)
      return
    }
    apply(id, URL.createObjectURL(blob), autoplay, startAt)
  })
}

function apply(id: string, url: string, autoplay: boolean, startAt: number) {
  if (currentUrl) URL.revokeObjectURL(currentUrl)
  currentUrl = url
  loadedId = id
  // Pause before switching: pausing keeps the audio session open, a natural end closes it.
  if (!audio.paused) audio.pause()
  audio.loop = true
  lastTime = 0
  audio.src = url
  if (startAt > 0) {
    audio.addEventListener('loadedmetadata', () => setTime(startAt), { once: true })
  }
  usePlayer.setState({ position: startAt, duration: useLibrary.getState().tracks[id]?.duration ?? 0 })
  plog('load', `${useLibrary.getState().tracks[id]?.title ?? id} autoplay=${autoplay}`)
  if (autoplay) tryPlay('load')
  void updateMediaSession(id)
  void prepareNext()
}

function persist() {
  const { queue, context, index, shuffle, repeat, position, source } = usePlayer.getState()
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ queue, context, index, shuffle, repeat, position, source }))
  } catch {
    /* storage full / private mode */
  }
}

// ---------- store ----------

export const usePlayer = create<PlayerState>()((set, get) => {
  const playAt = (index: number) => {
    set({ index })
    void load(get().queue[index], true)
  }

  return {
    queue: restored.queue ?? [],
    context: restored.context ?? restored.queue ?? [],
    index: restored.index ?? 0,
    shuffle: restored.shuffle ?? false,
    repeat: restored.repeat ?? 'off',
    isPlaying: false,
    position: restored.position ?? 0,
    duration: 0,
    source: restored.source ?? { type: 'library' },

    playList(ids, start, opts = {}) {
      if (!ids.length) return
      unlock()
      queuedIds.clear()
      set({ source: sourceFromNav() })
      const shuffle = opts.shuffle ?? get().shuffle
      let queue = ids
      let index = start ?? 0
      if (shuffle) {
        const first = start ?? Math.floor(Math.random() * ids.length)
        queue = [ids[first], ...shuffled(ids.filter((_, i) => i !== first))]
        index = 0
      }
      set({ context: ids, queue, shuffle, index })
      persist()
      void load(queue[index], true)
    },

    togglePlay() {
      if (audio.paused || loadedId !== get().queue[get().index]) resume('app button')
      else {
        plog('pause()', 'app button')
        audio.pause()
      }
    },

    next(auto = false) {
      const { queue, index, repeat, shuffle, context } = get()
      if (!queue.length) return
      if (!auto) {
        unlock()
        finishListen('skipped')
      }
      if (index + 1 < queue.length) return playAt(index + 1)
      if (repeat === 'all') {
        if (shuffle) set({ queue: shuffled(context) })
        return playAt(0)
      }
      // End of queue: rewind to the start, paused.
      set({ index: 0 })
      audio.pause()
      void load(get().queue[0], false)
    },

    prev() {
      const { index, queue, repeat } = get()
      if (!queue.length) return
      unlock()
      if (audio.currentTime > 3 || (index === 0 && repeat !== 'all')) {
        // Restarting the song counts as a new listen.
        finishListen('switched')
        setTime(0)
        if (!audio.paused) beginListen()
        return
      }
      playAt(index > 0 ? index - 1 : queue.length - 1)
    },

    seek(t) {
      if (loadedId === get().queue[get().index]) setTime(t)
      set({ position: t })
    },

    jumpTo(index) {
      unlock()
      playAt(index)
    },

    toggleShuffle() {
      const { shuffle, queue, index, context } = get()
      const cur = queue[index]
      if (!shuffle) {
        const at = context.indexOf(cur)
        const rest = at >= 0 ? context.filter((_, i) => i !== at) : context
        set({ shuffle: true, queue: cur ? [cur, ...shuffled(rest)] : shuffled(context), index: 0 })
      } else {
        const at = context.indexOf(cur)
        set(at >= 0 ? { shuffle: false, queue: context, index: at } : { shuffle: false })
      }
      persist()
      void refreshPrepared()
    },

    cycleRepeat() {
      const order: Repeat[] = ['off', 'all', 'one']
      set({ repeat: order[(order.indexOf(get().repeat) + 1) % order.length] })
      persist()
      void refreshPrepared()
    },

    playNext(ids) {
      const { queue, index } = get()
      if (!queue.length) return get().playList(ids)
      for (const id of ids) queuedIds.add(id)
      set({ queue: [...queue.slice(0, index + 1), ...ids, ...queue.slice(index + 1)] })
      persist()
      void refreshPrepared()
      toast(ids.length > 1 ? `Playing ${ids.length} songs next` : 'Playing next')
    },

    addToQueue(ids) {
      const { queue } = get()
      if (!queue.length) return get().playList(ids)
      for (const id of ids) queuedIds.add(id)
      set({ queue: [...queue, ...ids] })
      persist()
      void refreshPrepared()
      toast(ids.length > 1 ? `Added ${ids.length} songs to queue` : 'Added to queue')
    },

    removeFromQueue(i) {
      const { queue, index } = get()
      if (i === index) return
      set({ queue: queue.filter((_, j) => j !== i), index: i < index ? index - 1 : index })
      persist()
      void refreshPrepared()
    },
  }
})

async function refreshPrepared() {
  if (prepared) {
    URL.revokeObjectURL(prepared.url)
    prepared = null
  }
  await prepareNext()
}

// ---------- listening stats ----------

/** Songs added with Play next / Add to queue; their listens are tagged source 'queue'. */
const queuedIds = new Set<string>()

function sourceFromNav(): ListenSource {
  const top = useNav.getState().stack.at(-1)
  if (top?.type === 'playlist') {
    return { type: 'playlist', id: top.id, name: useLibrary.getState().playlists[top.id]?.name ?? '' }
  }
  if (top?.type === 'artist') return { type: 'artist', name: top.name }
  if (top?.type === 'folder') return { type: 'folder', path: top.path }
  return { type: 'library' }
}

function beginListen() {
  const id = loadedId
  const t = id ? useLibrary.getState().tracks[id] : undefined
  if (!id || !t) return
  const queued = queuedIds.delete(id)
  const { source, shuffle } = usePlayer.getState()
  const d = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : t.duration
  startListen(
    {
      trackId: id,
      title: t.title,
      artist: t.artist,
      album: t.album,
      durationMs: d ? Math.round(d * 1000) : undefined,
      source: queued ? { type: 'queue' } : source,
      shuffle,
    },
    audio.currentTime,
  )
  resetClock(audio.currentTime, !audio.paused)
}

// Save the in-progress listen when the app is backgrounded or closed, in case iOS kills it.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushListen()
})
window.addEventListener('pagehide', flushListen)

// ---------- events ----------

let lastPersist = 0
audio.addEventListener('timeupdate', () => {
  if (!loadedId) return
  if (isCurrentSource()) {
    // Fallback in case the loop's jump to 0:00 didn't fire 'seeking'.
    if (isWrap(audio.currentTime)) return onTrackEnd()
    tickListen(audio.currentTime)
    lastTime = audio.currentTime
  }
  usePlayer.setState({ position: audio.currentTime })
  if (Date.now() - lastPersist > 5000) {
    lastPersist = Date.now()
    persist()
  }
})
audio.addEventListener('loadedmetadata', () => {
  if (loadedId && Number.isFinite(audio.duration)) usePlayer.setState({ duration: audio.duration })
  updatePositionState()
})
audio.addEventListener('play', () => {
  if (loadedId) usePlayer.setState({ isPlaying: true })
  updatePositionState()
})
audio.addEventListener('playing', () => {
  consecutiveErrors = 0
  if (!isCurrentSource()) return
  if (!hasListen(loadedId!)) beginListen()
  else resetClock(audio.currentTime, true)
})
audio.addEventListener('pause', () => {
  usePlayer.setState({ isPlaying: false })
  persist()
  updatePositionState()
  if (isCurrentSource()) {
    tickListen(audio.currentTime)
    resetClock(audio.currentTime, false)
    flushListen()
  }
})
audio.addEventListener('seeking', () => {
  if (!isCurrentSource()) return
  if (isWrap(audio.currentTime)) return onTrackEnd()
  lastTime = audio.currentTime
  resetClock(audio.currentTime, !audio.paused)
})
audio.addEventListener('seeked', updatePositionState)
// Ignore events from the silent unlock clip or a superseded source.
const isCurrentSource = () => !!loadedId && audio.src === currentUrl

/** A track reached its end. With loop on, the element has already jumped back to 0:00 and keeps playing. */
function onTrackEnd() {
  plog('track end', st())
  lastTime = 0
  finishListen('finished')
  if (usePlayer.getState().repeat === 'one') {
    // The loop already restarted it; each repeat is its own listen.
    resetClock(audio.currentTime, !audio.paused)
    beginListen()
    return
  }
  usePlayer.getState().next(true)
}

// Only fires if loop was off (e.g. a browser that ignores it).
audio.addEventListener('ended', () => {
  if (!isCurrentSource()) return
  tickListen(audio.currentTime)
  if (usePlayer.getState().repeat === 'one') {
    setTime(0)
    audio.play().catch(() => {})
  }
  onTrackEnd()
})
audio.addEventListener('error', () => {
  if (!isCurrentSource()) return
  const t = useLibrary.getState().tracks[loadedId!]
  toast(`Can't play "${t?.title ?? 'this song'}"`)
  consecutiveErrors++
  if (consecutiveErrors < usePlayer.getState().queue.length) usePlayer.getState().next(true)
})

// ---------- lock screen / Control Center ----------

async function updateMediaSession(id: string) {
  if (!('mediaSession' in navigator)) return
  const t = useLibrary.getState().tracks[id]
  if (!t) return
  const art = t.hasArt ? await getArtUrl(id) : null
  navigator.mediaSession.metadata = new MediaMetadata({
    title: t.title,
    artist: t.artist,
    album: t.album ?? '',
    artwork: art
      ? [{ src: art, sizes: '512x512', type: 'image/jpeg' }]
      : [{ src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' }],
  })
}

function updatePositionState() {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return
  const d = audio.duration
  if (!Number.isFinite(d) || d <= 0) return
  try {
    navigator.mediaSession.setPositionState({ duration: d, position: Math.min(audio.currentTime, d), playbackRate: 1 })
  } catch {
    /* ignore */
  }
}

/**
 * iOS ignores handlers registered before the element becomes "Now Playing" and
 * falls back to ±10s buttons, so this runs again on every 'playing' event.
 */
function registerMediaHandlers() {
  if (!('mediaSession' in navigator)) return
  const ms = navigator.mediaSession
  const set = (a: MediaSessionAction, h: MediaSessionActionHandler | null) => {
    try {
      ms.setActionHandler(a, h)
    } catch {
      /* unsupported action */
    }
  }
  const logged = (a: string, fn: (d: MediaSessionActionDetails) => void) => (d: MediaSessionActionDetails) => {
    plog(`lock screen: ${a}`, st())
    fn(d)
  }
  // 'play' must always play: toggling could pause if iOS and the element disagree about the state.
  set('play', logged('play', () => resume('lock screen')))
  set('pause', logged('pause', () => audio.pause()))
  set('nexttrack', logged('next', () => usePlayer.getState().next()))
  set('previoustrack', logged('previous', () => usePlayer.getState().prev()))
  set('seekto', logged('seekto', (d) => d.seekTime != null && usePlayer.getState().seek(d.seekTime)))
  // Any seek handler makes iOS show ±10s instead of prev/next, so clear them explicitly.
  set('seekbackward', null)
  set('seekforward', null)
}

registerMediaHandlers()
audio.addEventListener('playing', () => {
  if (isCurrentSource()) registerMediaHandlers()
})

/** Tell iOS the real state explicitly, so the lock-screen button sends play when paused and pause when playing. */
function setPlaybackState(s: MediaSessionPlaybackState) {
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = s
}
audio.addEventListener('play', () => setPlaybackState('playing'))
audio.addEventListener('pause', () => setPlaybackState('paused'))

// ---------- playback log ----------

for (const e of ['play', 'playing', 'pause', 'waiting', 'stalled', 'ended', 'emptied', 'abort'] as const) {
  audio.addEventListener(e, () => {
    if (isCurrentSource()) plog(`audio ${e}`, st())
  })
}
audio.addEventListener('error', () => plog('audio error', `code=${audio.error?.code} ${audio.error?.message ?? ''} ${st()}`))
document.addEventListener('visibilitychange', () => plog(`page ${document.visibilityState}`, st()))
window.addEventListener('pagehide', () => plog('pagehide', st()))
window.addEventListener('pageshow', (e) => plog('pageshow', `persisted=${e.persisted} ${st()}`))

// iOS can report 'playing' while the time stays stuck; check that it really moves.
let progressTimer: ReturnType<typeof setTimeout> | undefined
let stuckRetried = false
audio.addEventListener('playing', () => {
  if (!isCurrentSource()) return
  const from = audio.currentTime
  clearTimeout(progressTimer)
  progressTimer = setTimeout(() => {
    if (audio.paused || !isCurrentSource()) return
    const moved = audio.currentTime - from
    if (moved > 0.5) {
      stuckRetried = false
      plog('progress ok', `moved=${moved.toFixed(1)}s ${st()}`)
      return
    }
    plog('STUCK: playing but time not moving', `moved=${moved.toFixed(1)}s ${st()}`)
    // Covers being stuck in the foreground too. Once per episode, so it can't loop.
    if (!stuckRetried) {
      stuckRetried = true
      reloadAndPlay('stuck')
    }
  }, 2500)
})

export const currentTrackId = (s: PlayerState) => s.queue[s.index] as string | undefined
