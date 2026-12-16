import { type Env, SCOPES, STATE_COOKIE, missingConfig, randomToken, redirect, redirectUri, setCookie } from '../../../server/auth'

// GET /api/auth/login → Google consent screen
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const missing = missingConfig(env)
  if (missing) return redirect(`/?auth_error=${encodeURIComponent(`Server missing ${missing}`)}`)

  const state = randomToken()
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(request),
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    // Always re-consent so Google reliably returns a refresh token.
    prompt: 'consent select_account',
    include_granted_scopes: 'true',
    state,
  })
  return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`, [setCookie(STATE_COOKIE, state, 600)])
}
