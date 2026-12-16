let cached: { token: string; expiresAt: number } | null = null
let inflight: Promise<string | null> | null = null

export class SignedOutError extends Error {
  constructor() {
    super('Signed out of Google')
  }
}

/** Returns a Drive access token, or throws SignedOutError if the session is gone. */
export async function getAccessToken(force = false): Promise<string> {
  if (!force && cached && cached.expiresAt - 60_000 > Date.now()) return cached.token
  inflight ??= (async () => {
    try {
      const res = await fetch('/api/auth/token', {
        method: 'POST',
        headers: { 'X-Requested-With': 'tunes' },
        credentials: 'same-origin',
      })
      if (res.status === 401) {
        cached = null
        return null
      }
      if (!res.ok) throw new Error(`Token request failed (${res.status})`)
      const data = (await res.json()) as { access_token: string; expires_in: number }
      cached = { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 }
      return cached.token
    } finally {
      inflight = null
    }
  })()
  const token = await inflight
  if (!token) throw new SignedOutError()
  return token
}

export function startSignIn() {
  window.location.href = '/api/auth/login'
}

export async function signOut() {
  cached = null
  await fetch('/api/auth/logout', {
    method: 'POST',
    headers: { 'X-Requested-With': 'tunes' },
    credentials: 'same-origin',
  }).catch(() => {})
}
