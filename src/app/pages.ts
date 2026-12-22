import { createElement, lazy, useState, type ComponentType } from 'react'

const loaders: (() => Promise<unknown>)[] = []

/**
 * A page in its own file, loaded when first opened (or by loadAllPages). Once it is here it shows at once, with no
 * loading state; a page already showing keeps its component, so it is never mounted again.
 */
// oxlint-disable-next-line typescript/no-explicit-any -- any page's props
export function page<M extends Record<K, ComponentType<any>>, K extends keyof M>(load: () => Promise<M>, name: K): M[K] {
  let loaded: M[K] | undefined
  let request: Promise<{ default: M[K] }> | undefined
  const loadPage = () =>
    (request ??= load().then(
      (module) => ({ default: (loaded = module[name]) }),
      (error: unknown) => {
        // Can be retried (offline on a first visit)
        request = undefined
        throw error
      },
    ))
  loaders.push(loadPage)
  const Lazy = lazy(loadPage)
  // oxlint-disable-next-line typescript/no-explicit-any -- the props pass through
  const Page = (props: any) => {
    // In an object: useState would call a component given as is
    const [{ Component }] = useState(() => ({ Component: (loaded ?? Lazy) as ComponentType }))
    return createElement(Component, props)
  }
  return Page as M[K]
}

/** Loads every page declared with page(): in the background after the first screen, and before tests. */
export async function loadAllPages(): Promise<void> {
  await Promise.all(loaders.map((load) => load().catch(() => {})))
}
