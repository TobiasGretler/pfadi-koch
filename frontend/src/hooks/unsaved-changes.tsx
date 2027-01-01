import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useBlocker, type BlockerFunction } from 'react-router-dom'
import { Button } from '@/components/ui/button'

type Guard = {
  add: (key: symbol) => void
  remove: (key: symbol) => void
  confirmDiscard: (action: () => void) => void
}
const GuardContext = createContext<Guard | null>(null)

export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const dirty = useRef(new Set<symbol>())
  const blocker = useBlocker(
    useCallback<BlockerFunction>(
      ({ currentLocation, nextLocation }) =>
        dirty.current.size > 0 &&
        (currentLocation.pathname !== nextLocation.pathname ||
          currentLocation.search !== nextLocation.search),
      [],
    ),
  )
  const [localAction, setLocalAction] = useState<{ run: () => void } | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const keepButton = useRef<HTMLButtonElement>(null)
  const open = localAction !== null || blocker.state === 'blocked'

  const beforeUnload = useCallback((event: BeforeUnloadEvent) => {
    event.preventDefault()
    event.returnValue = ''
  }, [])

  const guard = useMemo<Guard>(
    () => ({
      add: (key) => {
        if (!dirty.current.size) window.addEventListener('beforeunload', beforeUnload)
        dirty.current.add(key)
      },
      remove: (key) => {
        if (dirty.current.delete(key) && !dirty.current.size)
          window.removeEventListener('beforeunload', beforeUnload)
      },
      confirmDiscard: (action) => {
        if (dirty.current.size) setLocalAction({ run: action })
        else action()
      },
    }),
    [beforeUnload],
  )

  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) {
      element.showModal()
      keepButton.current?.focus()
    } else if (!open && element.open) {
      element.close()
    }
  }, [open])

  function keepEditing() {
    dialog.current?.close()
    if (blocker.state === 'blocked') blocker.reset()
    setLocalAction(null)
  }

  function discard() {
    dialog.current?.close()
    setLocalAction(null)
    if (blocker.state === 'blocked') blocker.proceed()
    else localAction?.run()
  }

  return (
    <GuardContext.Provider value={guard}>
      {children}
      <dialog
        ref={dialog}
        aria-labelledby="unsaved-changes-title"
        aria-describedby="unsaved-changes-description"
        className="w-[min(90vw,28rem)] rounded-xl border bg-white p-5 backdrop:bg-stone-900/60 sm:p-6"
        onCancel={(event) => {
          event.preventDefault()
          keepEditing()
        }}
      >
        <h2 id="unsaved-changes-title" className="text-xl font-bold">
          Ungespeicherte Änderungen
        </h2>
        <p id="unsaved-changes-description" className="mt-2">
          Möchtest du weiter bearbeiten oder deine ungespeicherten Änderungen verwerfen?
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button ref={keepButton} type="button" onClick={keepEditing}>
            Weiter bearbeiten
          </Button>
          <Button type="button" variant="outline" onClick={discard}>
            Änderungen verwerfen
          </Button>
        </div>
      </dialog>
    </GuardContext.Provider>
  )
}

export function useUnsavedChanges(when: boolean) {
  const guard = useContext(GuardContext)
  if (!guard) throw new Error('useUnsavedChanges requires UnsavedChangesProvider')
  const key = useMemo(() => Symbol(), [])
  const allowNavigation = useCallback(() => guard.remove(key), [guard, key])

  useLayoutEffect(() => {
    if (!when) return
    guard.add(key)
    return () => guard.remove(key)
  }, [guard, key, when])

  return { allowNavigation, confirmDiscard: guard.confirmDiscard }
}
