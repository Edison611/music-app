import { parseFileName, splitArtistTitle } from './parse'

export interface ExtractedMeta {
  title: string
  artist: string
  album?: string
  duration?: number
  art: Blob | null
}

/** Read ID3/MP4 tags; fall back to "Artist - Title" parsed from the filename. */
export async function extractMetadata(blob: Blob, fileName: string): Promise<ExtractedMeta> {
  const fromName = parseFileName(fileName)
  let title: string | undefined
  let artist: string | undefined
  let album: string | undefined
  let duration: number | undefined
  let art: Blob | null = null

  try {
    const { parseBlob } = await import('music-metadata')
    const meta = await parseBlob(blob, { duration: true })
    title = meta.common.title?.trim() || undefined
    artist = meta.common.artist?.trim() || undefined
    album = meta.common.album?.trim() || undefined
    duration = meta.format.duration
    const pic = meta.common.picture?.[0]
    if (pic) art = await resizeArt(new Blob([pic.data as BlobPart], { type: pic.format }))
  } catch (e) {
    console.warn('metadata parse failed', fileName, e)
  }

  // Tagged title without artist: YouTube rips often have "Artist - Song" as the title.
  if (title && !artist) {
    const split = splitArtistTitle(title)
    if (split.artist) ({ title, artist } = { title: split.title, artist: split.artist })
  }

  duration ??= await probeDuration(blob)

  return {
    title: title ?? fromName.title,
    artist: artist ?? fromName.artist ?? 'Unknown Artist',
    album,
    duration,
    art,
  }
}

/** Downscale embedded cover art so hundreds of covers stay cheap. */
async function resizeArt(src: Blob, max = 512): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(src)
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    bmp.close()
    return await new Promise((r) => canvas.toBlob((b) => r(b), 'image/jpeg', 0.85))
  } catch {
    return null
  }
}

function probeDuration(blob: Blob): Promise<number | undefined> {
  return new Promise((resolve) => {
    const a = document.createElement('audio')
    const url = URL.createObjectURL(blob)
    const done = (v?: number) => {
      URL.revokeObjectURL(url)
      resolve(v && Number.isFinite(v) ? v : undefined)
    }
    a.preload = 'metadata'
    a.onloadedmetadata = () => done(a.duration)
    a.onerror = () => done()
    setTimeout(() => done(), 5000)
    a.src = url
  })
}
