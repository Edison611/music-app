import { Share, SquarePlus } from 'lucide-react'
import { startSignIn } from '../lib/auth'

const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent)
const isStandalone =
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

export function Welcome() {
  return (
    <div className="pt-safe pb-safe flex h-full flex-col px-6">
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <img src="/logo.svg" alt="" className="mb-6 h-24 w-24 rounded-[26px] shadow-2xl shadow-emerald-500/20" />
        <h1 className="text-[32px] font-bold tracking-tight">Tunes</h1>
        <p className="mt-2 max-w-xs text-[15px] text-muted">
          Play the music in your Google Drive, even offline. Pick a folder and your songs sync automatically.
        </p>
      </div>

      {isIOS && !isStandalone && (
        <div className="mb-4 rounded-2xl bg-surface p-4 text-[14px] text-white/80">
          <div className="mb-2 font-semibold text-white">Install it first</div>
          <ol className="space-y-1.5">
            <li className="flex items-center gap-2">
              1. Tap <Share size={16} className="text-accent" /> Share in Safari
            </li>
            <li className="flex items-center gap-2">
              2. Choose <SquarePlus size={16} className="text-accent" /> Add to Home Screen
            </li>
            <li>3. Open Tunes from your Home Screen and connect there</li>
          </ol>
        </div>
      )}

      <button
        onClick={startSignIn}
        className="press mb-4 flex items-center justify-center gap-3 rounded-full bg-white py-3.5 text-[16px] font-semibold text-black"
      >
        <GoogleG />
        Connect Google Drive
      </button>
      <p className="mb-2 text-center text-[12px] text-white/40">
        Tunes only reads your files. Songs are stored on this device.
      </p>
    </div>
  )
}

function GoogleG() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}
