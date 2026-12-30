/**
 * Playback log for debugging iOS background/lock-screen problems. Keeps the last
 * few hundred events in localStorage (written synchronously, so it survives iOS
 * killing the app) and can be copied from Settings.
 */

const KEY = 'tunes.playlog'
const MAX = 400

let lines: string[] = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]
  } catch {
    return []
  }
})()

const stamp = () => {
  const d = new Date()
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`
}

export function plog(event: string, detail?: string) {
  lines.push(`${stamp()} ${event}${detail ? ` ${detail}` : ''}`)
  if (lines.length > MAX) lines = lines.slice(-MAX)
  try {
    localStorage.setItem(KEY, JSON.stringify(lines))
  } catch {
    /* storage full */
  }
}

export function playlogText(): string {
  return [`Tunes ${__APP_VERSION__} (${__BUILD__.commit}) built ${__BUILD__.time}`, navigator.userAgent, '', ...lines].join(
    '\n',
  )
}

export function clearPlaylog() {
  lines = []
  localStorage.removeItem(KEY)
}

plog('app start', `visibility=${document.visibilityState} standalone=${matchMedia('(display-mode: standalone)').matches}`)
