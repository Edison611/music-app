import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../lib/cn'

export function Sheet({
  open,
  onClose,
  children,
  className,
}: {
  open: boolean
  onClose(): void
  children: ReactNode
  className?: string
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="animate-fade-in absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        className={cn(
          'animate-sheet-up pb-safe relative max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-surface px-4 pt-3',
          className,
        )}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function SheetItem({
  icon,
  label,
  onClick,
  danger,
}: {
  icon: ReactNode
  label: string
  onClick(): void
  danger?: boolean
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-4 rounded-xl px-2 py-3.5 text-left text-[15px] active:bg-white/5',
        danger && 'text-red-400',
      )}
    >
      <span className={cn('text-white/70', danger && 'text-red-400')}>{icon}</span>
      {label}
    </button>
  )
}
