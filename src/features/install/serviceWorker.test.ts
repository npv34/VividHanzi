import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeApply, watchRegistration } from './serviceWorker.ts'

function fakeWorker(state = 'installing') {
  return Object.assign(new EventTarget(), { state }) as unknown as ServiceWorker & { state: string }
}
function fakeRegistration(fields: { waiting?: ServiceWorker; installing?: ServiceWorker }) {
  return Object.assign(new EventTarget(), { waiting: null, installing: null, ...fields }) as unknown as ServiceWorkerRegistration
}

describe('watchRegistration', () => {
  it('reports a worker already waiting when the page has a controller', () => {
    const waiting = fakeWorker('installed')
    const onWaiting = vi.fn()
    watchRegistration(fakeRegistration({ waiting }), true, onWaiting)
    expect(onWaiting).toHaveBeenCalledWith(waiting)
  })

  it('reports a newly installed worker', () => {
    const installing = fakeWorker()
    const registration = fakeRegistration({ installing })
    const onWaiting = vi.fn()
    watchRegistration(registration, true, onWaiting)
    registration.dispatchEvent(new Event('updatefound'))
    installing.dispatchEvent(new Event('statechange'))
    expect(onWaiting).not.toHaveBeenCalled()
    installing.state = 'installed'
    installing.dispatchEvent(new Event('statechange'))
    expect(onWaiting).toHaveBeenCalledOnce()
    expect(onWaiting).toHaveBeenCalledWith(installing)
  })

  it('stays quiet on the very first install', () => {
    const installing = fakeWorker()
    const registration = fakeRegistration({ installing, waiting: fakeWorker('installed') })
    const onWaiting = vi.fn()
    watchRegistration(registration, false, onWaiting)
    registration.dispatchEvent(new Event('updatefound'))
    installing.state = 'installed'
    installing.dispatchEvent(new Event('statechange'))
    expect(onWaiting).not.toHaveBeenCalled()
  })
})

describe('makeApply', () => {
  const reload = vi.fn()
  function setup() {
    const container = new EventTarget()
    vi.stubGlobal('navigator', { serviceWorker: container })
    vi.stubGlobal('location', { reload })
    return container
  }
  afterEach(() => {
    vi.unstubAllGlobals()
    reload.mockClear()
  })

  it('asks the worker to take over and reloads once when it does', () => {
    const container = setup()
    const worker = Object.assign(fakeWorker('installed'), { postMessage: vi.fn() })
    container.dispatchEvent(new Event('controllerchange'))
    expect(reload).not.toHaveBeenCalled()

    makeApply(worker)()
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    expect(reload).not.toHaveBeenCalled()
    container.dispatchEvent(new Event('controllerchange'))
    container.dispatchEvent(new Event('controllerchange'))
    expect(reload).toHaveBeenCalledOnce()
  })

  it('reloads at once when another tab already activated the worker', () => {
    setup()
    const worker = Object.assign(fakeWorker('activated'), { postMessage: vi.fn() })
    makeApply(worker)()
    expect(reload).toHaveBeenCalledOnce()
    expect(worker.postMessage).not.toHaveBeenCalled()
  })
})
