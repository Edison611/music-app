import { type Env, SESSION_COOKIE, clearSessionCookie, json, readCookie, unseal } from '../../../server/auth'

// POST /api/auth/logout → revoke the refresh token and clear the cookie
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (request.headers.get('X-Requested-With') !== 'tunes') return json({ error: 'bad_request' }, 400)

  const sealed = readCookie(request, SESSION_COOKIE)
  const refreshToken = sealed && (await unseal(sealed, env.SESSION_SECRET))
  if (refreshToken) {
    await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: refreshToken }),
    }).catch(() => {})
  }
  return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie() })
}
