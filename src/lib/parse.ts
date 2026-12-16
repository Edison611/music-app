// Pure helpers (unit-tested): filename → title/artist, shuffling, formatting.

const JUNK =
  /\s*[([](?:official\s*)?(?:music\s*|lyric(?:s)?\s*|hd\s*|hq\s*|4k\s*|audio\s*|visuali[sz]er\s*|video\s*|clip\s*)+(?:\s*video)?[)\]]|\s*[([](?:lyrics?|audio|hd|hq|4k|mv|m\/v|explicit|clean|official)[)\]]/gi

export function cleanTitle(s: string): string {
  return s
    .replace(JUNK, '')
    .replace(/\s*\|\s*.*$/, '') // "Song | Topic" style suffixes
    .replace(/_/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** "Artist - Song (Official Video).mp3" → { artist: 'Artist', title: 'Song' } */
export function parseFileName(fileName: string): { title: string; artist: string | null } {
  const base = fileName.replace(/\.[a-z0-9]{2,5}$/i, '')
  return splitArtistTitle(base)
}

export function splitArtistTitle(s: string): { title: string; artist: string | null } {
  const cleaned = cleanTitle(s)
  const m = cleaned.match(/^(.+?)\s+[-–—]\s+(.+)$/) ?? cleaned.match(/^(.+?)[-–—]\s+(.+)$/)
  if (m) {
    const artist = m[1].trim()
    const title = cleanTitle(m[2])
    if (artist && title) return { artist, title }
  }
  return { title: cleaned || s, artist: null }
}

export function shuffled<T>(arr: T[], rand: () => number = Math.random): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function formatTime(sec: number | undefined): string {
  if (!sec || !Number.isFinite(sec)) return '0:00'
  const s = Math.floor(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(v >= 10 ? 0 : 1)} ${units[i]}`
}

/** Stable hue from a string, for placeholder artwork. */
export function hueFor(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h % 360
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export const sortKey = (s: string) => s.toLocaleLowerCase().replace(/^the\s+/, '')
