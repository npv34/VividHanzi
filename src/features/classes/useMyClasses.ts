import { createContext, use } from 'react'
import type { ClassesErrorKind, MyClass } from './classesApi.ts'

export interface MyClassesValue {
  classes: MyClass[]
  /** Set when the last load failed. */
  error: ClassesErrorKind | null
  /** Until the first answer. */
  loading: boolean
  /** Reloads for the whole app; returns the list, or null if it failed or a newer reload replaced it. */
  reload: () => Promise<MyClass[] | null>
}

export const MyClassesContext = createContext<MyClassesValue>({ classes: [], error: null, loading: false, reload: () => Promise.resolve([]) })

/** The signed-in user's classes, one list for the whole app; empty when signed out or without a <MyClassesProvider>. */
export function useMyClasses(): MyClassesValue {
  return use(MyClassesContext)
}
