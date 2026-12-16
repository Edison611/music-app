import {
  type Env,
  SCOPES,
  STATE_COOKIE,
  readCookie,
  redirect,
  redirectUri,
  seal,
  sessionCookie,
  setCookie,
} from '../../../server/auth'

// GET /api/auth/callback?code=…&state=… → store encrypted refresh token in an HttpOnly cookie
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url)
  const clearState = setCookie(STATE_COOKIE, '', 0)
  const fail = (msg: string) => redirect(`/?auth_error=${encodeURIComponent(msg)}`, [clearState])

  const error = url.searchParams.get('error')
  if (error) return fail(error === 'access_denied' ? 'Sign-in was cancelled' : error)

  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  if (!code || !state || state !== readCookie(request, STATE_COOKIE)) {
    return fail('Sign-in expired, please try again')
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(request),
      grant_type: 'authorization_code',
    }),
  })
  const data = (await res.json()) as { refresh_token?: string; scope?: string; error_description?: string }
  if (!res.ok || !data.refresh_token) {
    return fail(data.error_description ?? 'Google did not return a refresh token')
  }

  // Granular consent lets users untick scopes; we need Drive read access.
  const granted = (data.scope ?? '').split(' ')
  if (!granted.includes(SCOPES[0])) {
    return fail('Please allow access to your Google Drive files')
  }

  const sealed = await seal(data.refresh_token, env.SESSION_SECRET)
  return redirect('/?signed_in=1', [clearState, sessionCookie(sealed)])
}
