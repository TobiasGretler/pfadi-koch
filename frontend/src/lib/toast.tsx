import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

type Notice = { message: string; error: boolean }
const ToastContext = createContext<(message: string, error?: boolean) => void>(() => {})
export function ToastProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice>()
  const toast = useCallback((message: string, error = false) => {
    setNotice({ message, error })
  }, [])
  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(undefined), 6000)
    return () => window.clearTimeout(timeout)
  }, [notice])
  return (
    <ToastContext.Provider value={toast}>
      {children}
      {notice && (
        <div
          role={notice.error ? 'alert' : 'status'}
          className={`pointer-events-none fixed bottom-4 right-4 z-50 w-[min(24rem,calc(100vw-2rem))] rounded-lg border border-white/30 p-4 text-sm text-white ${notice.error ? 'bg-red-800' : 'bg-forest'}`}
        >
          {notice.message}
        </div>
      )}
    </ToastContext.Provider>
  )
}
export const useToast = () => useContext(ToastContext)
