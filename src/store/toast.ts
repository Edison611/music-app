import { create } from 'zustand'

interface ToastState {
  message: string | null
  key: number
}

export const useToast = create<ToastState>()(() => ({ message: null, key: 0 }))

let timer: ReturnType<typeof setTimeout> | undefined

export function toast(message: string) {
  useToast.setState((s) => ({ message, key: s.key + 1 }))
  clearTimeout(timer)
  timer = setTimeout(() => useToast.setState({ message: null }), 3200)
}
