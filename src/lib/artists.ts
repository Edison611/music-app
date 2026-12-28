// Pure helpers: collapse messy artist tags into one "main artist" per track.

import type { Track } from './db'

/** Separators that always mean "another artist follows". */
const STRONG = /\s+(?:feat\.?|ft\.?|featuring|with|vs\.?|x|×)\s+/i
/** "(feat. Someone)" / "[ft Someone]" anywhere in the artist field. */
const FEAT_PAREN = /\s*[([](?:feat\.?|ft\.?|featuring|with)\s[^)\]]*[)\]]/gi
/** Separators that are also part of real names (Simon & Garfunkel, AC/DC, Tyler, The Creator). */
const WEAK = /\s*(?:,|;|&|\+|\/|\s+and\s+)\s*/gi

/** Grouping key: "K/DA", "K DA", "kda" and "The Weeknd"/"Weeknd" match. */
export function artistKey(name: string): string {
  const base = name.trim().replace(/^the\s+/i, '')
  const key = base
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
  return key || name.trim().toLowerCase()
}

const tidy = (s: string) => s.trim().replace(/[\s,;&+/-]+$/, '').trim()

/** Drop "feat./ft./x/with/vs." parts; these always introduce a guest artist. */
function stripFeatured(raw: string): string {
  const noParen = raw.replace(FEAT_PAREN, '')
  return tidy(noParen.split(STRONG)[0]) || raw.trim()
}

/**
 * Pick the first-listed artist. A weak separator (",", "&", "/", "+", "and")
 * only splits when the first part is an artist that also appears on its own,
 * or when it's a comma list (tag libraries join artists as "A, B & C") that
 * isn't "Tyler, The Creator"-style.
 */
export function primaryArtist(raw: string, knownKeys: Set<string>): string {
  const base = stripFeatured(raw)
  let commaCut: string | null = null
  for (const m of base.matchAll(WEAK)) {
    const first = tidy(base.slice(0, m.index))
    const rest = base.slice(m.index + m[0].length)
    if (!first || !rest.trim()) continue
    // "K/DA, Madison Beer": the "/" prefix "K" isn't an artist, the "," prefix "K/DA" is.
    if (knownKeys.has(artistKey(first))) return first
    const sep = m[0].trim()
    if (commaCut === null && (sep === ',' || sep === ';') && !/^the\s/i.test(rest)) commaCut = first
  }
  return commaCut ?? base
}

/** Visual weight of a spelling: capitals and punctuation ("K/DA" beats "KDA" beats "kda"). */
const spellingScore = (s: string) => s.replace(/[\sa-z0-9]/g, '').length

/** Map track id → main artist display name, merging spelling variants. */
export function mainArtists(tracks: Track[]): Map<string, string> {
  // Every artist as written (minus "feat." guests) counts as a real name.
  const knownKeys = new Set(tracks.map((t) => artistKey(stripFeatured(t.artist))))
  const primary = new Map(tracks.map((t) => [t.id, primaryArtist(t.artist, knownKeys)]))

  // For each key, count spellings and keep the most common one.
  const spellings = new Map<string, Map<string, number>>()
  for (const name of primary.values()) {
    const k = artistKey(name)
    const counts = spellings.get(k) ?? new Map<string, number>()
    counts.set(name, (counts.get(name) ?? 0) + 1)
    spellings.set(k, counts)
  }
  const display = new Map<string, string>()
  for (const [k, counts] of spellings) {
    const best = [...counts.entries()].sort(
      ([a, ca], [b, cb]) => cb - ca || spellingScore(b) - spellingScore(a) || a.localeCompare(b),
    )[0][0]
    display.set(k, best)
  }

  return new Map([...primary].map(([id, name]) => [id, display.get(artistKey(name))!]))
}
