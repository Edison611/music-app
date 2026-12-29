import { getAccessToken } from './auth'

const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
export const FOLDER_MIME = 'application/vnd.google-apps.folder'

export interface DriveFile {
  id: string
  name: string
  mimeType: string
  size?: string
  md5Checksum?: string
  modifiedTime?: string
}

export interface DriveUser {
  displayName: string
  emailAddress: string
  photoLink?: string
}

/** fetch with a bearer token; retries once with a fresh token on 401. */
async function driveFetch(url: string, init: RequestInit = {}, signal?: AbortSignal): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await getAccessToken(attempt > 0)
    const headers = new Headers(init.headers)
    headers.set('Authorization', `Bearer ${token}`)
    const res = await fetch(url, { ...init, headers, signal })
    if (res.status === 401 && attempt === 0) continue
    if (!res.ok) {
      let msg = `Drive error ${res.status}`
      try {
        const body = (await res.json()) as { error?: { message?: string } }
        if (body.error?.message) msg = body.error.message
      } catch {
        /* not json */
      }
      throw new Error(msg)
    }
    return res
  }
  throw new Error('unreachable')
}

const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

export async function getUser(): Promise<DriveUser> {
  const res = await driveFetch(`${API}/about?fields=user(displayName,emailAddress,photoLink)`)
  return ((await res.json()) as { user: DriveUser }).user
}

async function listAll(query: string, fields: string, extra: Record<string, string> = {}): Promise<DriveFile[]> {
  const out: DriveFile[] = []
  let pageToken: string | undefined
  do {
    const params = new URLSearchParams({
      q: query,
      fields: `nextPageToken, files(${fields})`,
      pageSize: '1000',
      ...extra,
      ...(pageToken ? { pageToken } : {}),
    })
    const res = await driveFetch(`${API}/files?${params}`)
    const data = (await res.json()) as { files: DriveFile[]; nextPageToken?: string }
    out.push(...data.files)
    pageToken = data.nextPageToken
  } while (pageToken)
  return out
}

export async function listFolders(parentId: string): Promise<DriveFile[]> {
  const files = await listAll(
    `'${q(parentId)}' in parents and mimeType = '${FOLDER_MIME}' and trashed = false`,
    'id,name,mimeType',
    { orderBy: 'name' },
  )
  return files
}

export async function searchFolders(name: string): Promise<DriveFile[]> {
  return listAll(`name contains '${q(name)}' and mimeType = '${FOLDER_MIME}' and trashed = false`, 'id,name,mimeType', {
    orderBy: 'name',
  })
}

const AUDIO_EXT = /\.(mp3|m4a|aac|mp4|wav|flac|aif|aiff|alac|caf|ogg|opus|webm)$/i

export function isAudio(f: DriveFile) {
  return f.mimeType.startsWith('audio/') || AUDIO_EXT.test(f.name)
}

/** All audio files under a folder, recursively, tagged with their sub-folder path. */
export async function listAudioRecursive(rootId: string): Promise<(DriveFile & { folder: string })[]> {
  const out: (DriveFile & { folder: string })[] = []
  const queue: { id: string; path: string }[] = [{ id: rootId, path: '' }]
  const seen = new Set<string>()
  while (queue.length) {
    const { id, path } = queue.shift()!
    if (seen.has(id)) continue
    seen.add(id)
    const children = await listAll(
      `'${q(id)}' in parents and trashed = false`,
      'id,name,mimeType,size,md5Checksum,modifiedTime',
    )
    for (const f of children) {
      if (f.mimeType === FOLDER_MIME) queue.push({ id: f.id, path: path ? `${path}/${f.name}` : f.name })
      else if (isAudio(f)) out.push({ ...f, folder: path })
    }
  }
  return out
}

export async function downloadFile(id: string, signal?: AbortSignal): Promise<Blob> {
  const res = await driveFetch(`${API}/files/${encodeURIComponent(id)}?alt=media`, {}, signal)
  return res.blob()
}

// --- appDataFolder: hidden per-app storage, used to sync playlists across devices ---

export async function findAppDataFile(name: string): Promise<DriveFile | null> {
  const files = await listAll(`name = '${q(name)}' and trashed = false`, 'id,name,mimeType,modifiedTime', {
    spaces: 'appDataFolder',
  })
  return files[0] ?? null
}

export async function readAppDataJson<T>(id: string): Promise<T> {
  const res = await driveFetch(`${API}/files/${encodeURIComponent(id)}?alt=media`)
  return (await res.json()) as T
}

/** All appDataFolder files whose name starts with `prefix`. */
export async function listAppDataFiles(prefix: string): Promise<DriveFile[]> {
  const files = await listAll(`name contains '${q(prefix)}' and trashed = false`, 'id,name,mimeType,modifiedTime', {
    spaces: 'appDataFolder',
  })
  return files.filter((f) => f.name.startsWith(prefix))
}

export async function writeAppDataJson(name: string, data: unknown, existingId?: string): Promise<string> {
  return (await writeAppDataFile(name, data, existingId)).id
}

/** Like writeAppDataJson, but also returns the new modifiedTime. */
export async function writeAppDataFile(
  name: string,
  data: unknown,
  existingId?: string,
): Promise<{ id: string; modifiedTime?: string }> {
  const body = JSON.stringify(data)
  if (existingId) {
    const res = await driveFetch(`${UPLOAD}/files/${encodeURIComponent(existingId)}?uploadType=media&fields=id,modifiedTime`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
    })
    return (await res.json()) as { id: string; modifiedTime?: string }
  }
  const boundary = `tunes${Math.random().toString(36).slice(2)}`
  const multipart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name, parents: ['appDataFolder'] }) +
    `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`
  const res = await driveFetch(`${UPLOAD}/files?uploadType=multipart&fields=id,modifiedTime`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: multipart,
  })
  return (await res.json()) as { id: string; modifiedTime?: string }
}
