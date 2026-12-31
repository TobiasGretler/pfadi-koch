import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'

type Notice = { id: number; message: string; error: boolean }
const ToastContext = createContext<(message: string, error?: boolean) => void>(() => {})
export function ToastProvider({ children }: { children: ReactNode }) {
  const [notices, setNotices] = useState<Notice[]>([])
  const toast = useCallback((message: string, error = false) => {
    const id = Date.now() + Math.random()
    setNotices((current) => [...current, { id, message, error }])
    window.setTimeout(() => setNotices((current) => current.filter((n) => n.id !== id)), 6000)
  }, [])
  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div
        className="fixed bottom-4 right-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
        aria-live="polite"
      >
        {notices.map((n) => (
          <div
            key={n.id}
            role={n.error ? 'alert' : 'status'}
            className={`rounded-lg p-4 text-sm text-white shadow-lg ${n.error ? 'bg-red-800' : 'bg-forest'}`}
          >
            {n.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
export const useToast = () => useContext(ToastContext)
