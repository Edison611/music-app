import { useEffect, useRef, useState } from 'react'
import { Sheet } from './Sheet'

export function NameDialog({
  open,
  title,
  confirm,
  initial = '',
  onClose,
  onSubmit,
}: {
  open: boolean
  title: string
  confirm: string
  initial?: string
  onClose(): void
  onSubmit(name: string): void
}) {
  const [name, setName] = useState(initial)
  const ref = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setName(initial)
      setTimeout(() => ref.current?.focus(), 50)
    }
  }, [open, initial])

  return (
    <Sheet open={open} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) onSubmit(name.trim())
        }}
        className="px-2 pb-2"
      >
        <h2 className="pb-4 text-lg font-semibold">{title}</h2>
        <input
          ref={ref}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Playlist name"
          className="w-full rounded-xl bg-surface-2 px-4 py-3 text-[16px] outline-none placeholder:text-white/30 focus:ring-2 focus:ring-accent/60"
        />
        <div className="mt-4 flex gap-3">
          <button type="button" onClick={onClose} className="press flex-1 rounded-full bg-surface-2 py-3 font-medium">
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="press flex-1 rounded-full bg-accent py-3 font-semibold text-black disabled:opacity-40"
          >
            {confirm}
          </button>
        </div>
      </form>
    </Sheet>
  )
}
