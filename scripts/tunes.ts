// Command-line access to your Tunes library, for managing playlists and
// artist/title fixes from a computer. Run with Node 24+: `npm run tunes -- <command>`.
//
// It talks to the same hidden Drive app-data folder the app uses, so it signs
// in with the app's own OAuth client (GOOGLE_CLIENT_ID/SECRET in .dev.vars) and
// asks only for the drive.appdata scope: it can't see or touch your music files.
//
//   login                      one-time browser sign-in; saves a refresh token to .tunes/token.json
//   pull                       download library.json, playlists.json and edits.json into .tunes/
//   songs [text]               list songs (edits applied), optionally filtered
//   push playlists|edits       upload .tunes/playlists.json or .tunes/edits.json
//
// The phone uploads library.json after each sync, applies edits.json at the
// start of each sync, and merges playlists.json like it does across devices.

import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const DIR = join(ROOT, '.tunes')
const TOKEN_FILE = join(DIR, 'token.json')
const STATE_FILE = join(DIR, 'state.json')
const PORT = 8788
const REDIRECT = `http://localhost:${PORT}/api/auth/callback`
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'

const FILES = { library: 'library.json', playlists: 'playlists.json', edits: 'edits.json' } as const
type Kind = keyof typeof FILES

interface Song {
  id: string
  title: string
  artist: string
  album?: string
  duration?: number
  folder: string
  fileName: string
  addedAt: number
}
interface Playlist {
  id: string
  name: string
  trackIds: string[]
  createdAt: number
  updatedAt: number
}
interface TrackEdit {
  artist?: string
  title?: string
  album?: string
  updatedAt?: number
}
const EDIT_FIELDS = ['artist', 'title', 'album'] as const
const editFields = (e: TrackEdit | undefined) =>
  Object.fromEntries(EDIT_FIELDS.filter((k) => e?.[k]?.trim()).map((k) => [k, e![k]!.trim()]))
interface LibraryFile {
  version: 1
  updatedAt: number
  tracks: Song[]
}
interface PlaylistFile {
  version: 1
  updatedAt: number
  playlists: Playlist[]
}
interface EditsFile {
  version: 1
  updatedAt: number
  tracks: Record<string, TrackEdit>
}

function fail(msg: string): never {
  console.error(msg)
  process.exit(1)
}

function readJson<T>(path: string): T | null {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null
}

function writeJson(path: string, data: unknown) {
  mkdirSync(DIR, { recursive: true })
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`)
}

function oauthClient() {
  const vars: Record<string, string> = {}
  const path = join(ROOT, '.dev.vars')
  if (existsSync(path)) {
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/)
      if (m) vars[m[1]] = m[2].replace(/^"(.*)"$/, '$1')
    }
  }
  const id = process.env.GOOGLE_CLIENT_ID ?? vars.GOOGLE_CLIENT_ID
  const secret = process.env.GOOGLE_CLIENT_SECRET ?? vars.GOOGLE_CLIENT_SECRET
  if (!id?.endsWith('.apps.googleusercontent.com') || !secret || secret.includes('xxxx'))
    fail('Put the real GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .dev.vars (same values as on Cloudflare).')
  return { id, secret }
}

async function tokenRequest(params: Record<string, string>) {
  const { id, secret } = oauthClient()
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: secret, ...params }),
  })
  const data = (await res.json()) as { access_token?: string; refresh_token?: string; error?: string; error_description?: string }
  if (!res.ok || !data.access_token) fail(`Google token error: ${data.error_description ?? data.error ?? res.status}`)
  return data
}

let cachedToken: string | null = null
async function accessToken(): Promise<string> {
  if (cachedToken) return cachedToken
  const saved = readJson<{ refresh_token: string }>(TOKEN_FILE)
  if (!saved?.refresh_token) fail('Not signed in. Run: npm run tunes -- login')
  const data = await tokenRequest({ refresh_token: saved.refresh_token, grant_type: 'refresh_token' })
  cachedToken = data.access_token!
  return cachedToken
}

async function drive(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${await accessToken()}`)
  const res = await fetch(url, { ...init, headers })
  if (!res.ok) fail(`Drive error ${res.status}: ${await res.text()}`)
  return res
}

async function findFile(name: string): Promise<{ id: string; modifiedTime: string } | null> {
  const params = new URLSearchParams({
    q: `name = '${name}' and trashed = false`,
    spaces: 'appDataFolder',
    fields: 'files(id,modifiedTime)',
    orderBy: 'modifiedTime desc',
  })
  const res = await drive(`${API}/files?${params}`)
  return ((await res.json()) as { files: { id: string; modifiedTime: string }[] }).files[0] ?? null
}

async function readRemote<T>(kind: Kind): Promise<{ data: T | null; modifiedTime: string | null }> {
  const file = await findFile(FILES[kind])
  if (!file) return { data: null, modifiedTime: null }
  const res = await drive(`${API}/files/${file.id}?alt=media`)
  return { data: (await res.json()) as T, modifiedTime: file.modifiedTime }
}

async function writeRemote(kind: Kind, data: unknown) {
  const body = JSON.stringify(data)
  const existing = await findFile(FILES[kind])
  if (existing) {
    await drive(`${UPLOAD}/files/${existing.id}?uploadType=media`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
    })
    return
  }
  const boundary = `tunes${randomBytes(8).toString('hex')}`
  const multipart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    JSON.stringify({ name: FILES[kind], parents: ['appDataFolder'] }) +
    `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`
  await drive(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: multipart,
  })
}

// ---------- commands ----------

async function login() {
  const { id } = oauthClient()
  const state = randomBytes(16).toString('hex')
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: id,
    redirect_uri: REDIRECT,
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline',
    prompt: 'consent select_account',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  })}`

  const code = await new Promise<string>((resolve, reject) => {
    const server = createServer((req, res) => {
      const u = new URL(req.url ?? '/', REDIRECT)
      if (u.pathname !== '/api/auth/callback') return void res.writeHead(404).end()
      const ok = u.searchParams.get('state') === state && u.searchParams.get('code')
      res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end(ok ? 'Signed in. You can close this tab.' : `Sign-in failed: ${u.searchParams.get('error') ?? 'bad state'}`)
      server.close()
      if (ok) resolve(u.searchParams.get('code')!)
      else reject(new Error(u.searchParams.get('error') ?? 'bad state'))
    })
    server.on('error', (e) => reject(new Error(`Port ${PORT} is busy (is "npm run preview" running?): ${e.message}`)))
    server.listen(PORT, '127.0.0.1', () => {
      console.log(`Opening Google sign-in. If no browser opens, visit:\n${url}\n`)
      if (process.platform === 'win32') spawn('rundll32', ['url.dll,FileProtocolHandler', url], { stdio: 'ignore' })
      else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { stdio: 'ignore' })
    })
  }).catch((e: Error) => fail(e.message))

  const data = await tokenRequest({ code, code_verifier: verifier, redirect_uri: REDIRECT, grant_type: 'authorization_code' })
  if (!data.refresh_token) fail('Google did not return a refresh token. Run login again.')
  writeJson(TOKEN_FILE, { refresh_token: data.refresh_token })
  console.log(`Signed in. Token saved to ${TOKEN_FILE}`)
}

async function pull() {
  const state: Record<string, string | null> = {}
  for (const kind of Object.keys(FILES) as Kind[]) {
    const { data, modifiedTime } = await readRemote<unknown>(kind)
    state[kind] = modifiedTime
    if (data) writeJson(join(DIR, FILES[kind]), data)
    console.log(`${FILES[kind].padEnd(15)} ${data ? `saved (Drive copy from ${modifiedTime})` : 'not on Drive yet'}`)
  }
  writeJson(STATE_FILE, state)
  const lib = readJson<LibraryFile>(join(DIR, FILES.library))
  if (lib) console.log(`\n${lib.tracks.length} songs, uploaded by the phone at ${new Date(lib.updatedAt).toLocaleString()}`)
  else console.log('\nNo library.json yet: open Tunes on your phone while online so it syncs once.')
}

function localLibrary(): Song[] {
  const lib = readJson<LibraryFile>(join(DIR, FILES.library))
  if (!lib) fail('No .tunes/library.json. Run: npm run tunes -- pull')
  const edits = readJson<EditsFile>(join(DIR, FILES.edits))?.tracks ?? {}
  return lib.tracks.map((t) => ({ ...t, ...editFields(edits[t.id]) }))
}

function songs(filter?: string) {
  const q = filter?.toLowerCase()
  const list = localLibrary()
    .filter((t) => !q || `${t.artist} ${t.title} ${t.folder} ${t.fileName}`.toLowerCase().includes(q))
    .sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title))
  for (const t of list) console.log(`${t.id} | ${t.artist} | ${t.title}${t.folder ? ` | ${t.folder}` : ''}`)
  console.log(`\n${list.length} songs`)
}

/** Refuse to overwrite a Drive copy that changed after the last pull (e.g. edited on the phone). */
async function checkNotStale(kind: Kind, force: boolean) {
  const pulled = readJson<Record<string, string | null>>(STATE_FILE)?.[kind] ?? null
  const now = (await findFile(FILES[kind]))?.modifiedTime ?? null
  if (now !== pulled && !force)
    fail(`${FILES[kind]} changed on Drive since your last pull. Run pull, redo your change, then push (or add --force).`)
}

async function push(kind: string | undefined, force: boolean) {
  if (kind !== 'playlists' && kind !== 'edits') fail('Usage: push playlists|edits [--force]')
  const ids = new Set(localLibrary().map((t) => t.id))
  const path = join(DIR, FILES[kind])
  const now = Date.now()

  if (kind === 'playlists') {
    const file = readJson<Partial<PlaylistFile>>(path)
    if (!Array.isArray(file?.playlists)) fail(`${path} needs a "playlists" array`)
    const playlists = file.playlists.map((p: Partial<Playlist>) => {
      if (!p.name || !Array.isArray(p.trackIds)) fail(`Each playlist needs "name" and "trackIds": ${JSON.stringify(p)}`)
      const unknown = p.trackIds.filter((id) => !ids.has(id))
      if (unknown.length) fail(`Playlist "${p.name}" has unknown song ids: ${unknown.join(', ')}`)
      return { id: p.id ?? randomUUID(), name: p.name, trackIds: p.trackIds, createdAt: p.createdAt ?? now, updatedAt: p.updatedAt ?? now }
    })
    await checkNotStale(kind, force)
    const out: PlaylistFile = { version: 1, updatedAt: now, playlists }
    await writeRemote(kind, out)
    writeJson(path, out)
    console.log(`Uploaded ${playlists.length} playlists.`)
  } else {
    const file = readJson<Partial<EditsFile>>(path)
    if (!file?.tracks || typeof file.tracks !== 'object') fail(`${path} needs a "tracks" object: { "<song id>": { "artist": "..." } }`)
    const unknown = Object.keys(file.tracks).filter((id) => !ids.has(id))
    if (unknown.length) fail(`edits.json has unknown song ids: ${unknown.join(', ')}`)
    await checkNotStale(kind, force)
    // Stamp entries that differ from Drive so the phone's per-song merge sees them as newest.
    const remote = (await readRemote<EditsFile>('edits')).data?.tracks ?? {}
    const tracks: Record<string, TrackEdit> = {}
    for (const [id, e] of Object.entries(file.tracks)) {
      const same = JSON.stringify(editFields(e)) === JSON.stringify(editFields(remote[id]))
      tracks[id] = { ...editFields(e), updatedAt: same ? (remote[id]?.updatedAt ?? now) : now }
    }
    // A song removed from the file becomes an empty, newer entry, which clears it everywhere.
    for (const id of Object.keys(remote)) if (!tracks[id]) tracks[id] = { updatedAt: now }
    const out: EditsFile = { version: 1, updatedAt: now, tracks }
    await writeRemote(kind, out)
    writeJson(path, out)
    console.log(`Uploaded fixes for ${Object.values(tracks).filter((e) => Object.keys(editFields(e)).length).length} songs.`)
  }
  const state = readJson<Record<string, string | null>>(STATE_FILE) ?? {}
  state[kind] = (await findFile(FILES[kind]))?.modifiedTime ?? null
  writeJson(STATE_FILE, state)
  console.log('The phone picks this up the next time Tunes opens online (or Settings → Sync now).')
}

const [cmd, ...args] = process.argv.slice(2)
const force = args.includes('--force')
const rest = args.filter((a) => a !== '--force')
if (cmd === 'login') await login()
else if (cmd === 'pull') await pull()
else if (cmd === 'songs') songs(rest.join(' ') || undefined)
else if (cmd === 'push') await push(rest[0], force)
else fail('Commands: login | pull | songs [text] | push playlists|edits [--force]')
