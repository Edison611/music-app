import { type Env, SESSION_COOKIE, clearSessionCookie, json, readCookie, unseal } from '../../../server/auth'

// POST /api/auth/token → fresh short-lived access token from the refresh-token cookie
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  // Cheap CSRF guard: cross-site forms can't set custom headers.
  if (request.headers.get('X-Requested-With') !== 'tunes') return json({ error: 'bad_request' }, 400)

  const sealed = readCookie(request, SESSION_COOKIE)
  const refreshToken = sealed && (await unseal(sealed, env.SESSION_SECRET))
  if (!refreshToken) return json({ error: 'signed_out' }, 401, { 'Set-Cookie': clearSessionCookie() })

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  })
  const data = (await res.json()) as { access_token?: string; expires_in?: number; error?: string }

  if (data.error === 'invalid_grant') {
    // Revoked or expired: the user has to sign in again.
    return json({ error: 'signed_out' }, 401, { 'Set-Cookie': clearSessionCookie() })
  }
  if (!res.ok || !data.access_token) return json({ error: data.error ?? 'token_failed' }, 502)

  return json({ access_token: data.access_token, expires_in: data.expires_in ?? 3600 })
}
