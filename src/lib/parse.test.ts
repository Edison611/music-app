import { describe, expect, it } from 'vitest'
import { cleanTitle, formatTime, parseFileName, shuffled } from './parse'

describe('parseFileName', () => {
  it('splits artist and title and strips YouTube junk', () => {
    expect(parseFileName('Daft Punk - Get Lucky (Official Video).mp3')).toEqual({ artist: 'Daft Punk', title: 'Get Lucky' })
    expect(parseFileName('Adele - Hello [Official Music Video].mp3')).toEqual({ artist: 'Adele', title: 'Hello' })
    expect(parseFileName('Tame Impala – The Less I Know The Better (Lyrics).m4a')).toEqual({
      artist: 'Tame Impala',
      title: 'The Less I Know The Better',
    })
  })

  it('falls back to the whole name as title', () => {
    expect(parseFileName('Blinding Lights.mp3')).toEqual({ title: 'Blinding Lights', artist: null })
    expect(parseFileName('lofi_beats_to_study (Audio).mp3')).toEqual({ title: 'lofi beats to study', artist: null })
  })

  it('keeps meaningful parentheses', () => {
    expect(cleanTitle('Song (feat. Someone)')).toBe('Song (feat. Someone)')
    expect(cleanTitle('Song (Remix)')).toBe('Song (Remix)')
  })
})

describe('shuffled', () => {
  it('is a permutation and does not mutate', () => {
    const src = [1, 2, 3, 4, 5]
    const out = shuffled(src)
    expect(out.slice().sort()).toEqual(src)
    expect(src).toEqual([1, 2, 3, 4, 5])
  })
})

describe('formatTime', () => {
  it('formats', () => {
    expect(formatTime(0)).toBe('0:00')
    expect(formatTime(65.4)).toBe('1:05')
    expect(formatTime(3725)).toBe('1:02:05')
  })
})
