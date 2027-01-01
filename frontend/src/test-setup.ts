import { transferableAbortController } from 'node:util'

// Data-router navigation passes an AbortSignal to Node's Request in jsdom tests.
if (typeof window !== 'undefined') {
  const controller = transferableAbortController()
  Object.assign(globalThis, {
    AbortController: controller.constructor,
    AbortSignal: controller.signal.constructor,
  })
}
