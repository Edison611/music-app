import { useEffect, useState } from 'react'
import { getArt } from './db'

// Object URLs for cover art, created once per track and kept for the session.
const urls = new Map<string, string | null>()
const pending = new Map<string, Promise<string | null>>()

export function getArtUrl(id: string): Promise<string | null> {
  if (urls.has(id)) return Promise.resolve(urls.get(id)!)
  let p = pending.get(id)
  if (!p) {
    p = getArt(id)
      .then((blob) => {
        const url = blob ? URL.createObjectURL(blob) : null
        urls.set(id, url)
        return url
      })
      .catch(() => null)
      .finally(() => pending.delete(id))
    pending.set(id, p)
  }
  return p
}

export function useArtUrl(id: string | undefined, hasArt: boolean | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => (id && urls.get(id)) || null)
  useEffect(() => {
    if (!id || !hasArt) {
      setUrl(null)
      return
    }
    let alive = true
    const cached = urls.get(id)
    if (cached !== undefined) setUrl(cached)
    else void getArtUrl(id).then((u) => alive && setUrl(u))
    return () => {
      alive = false
    }
  }, [id, hasArt])
  return url
}
