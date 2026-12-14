import type { SupabaseClient } from '@supabase/supabase-js'
import { vi } from 'vitest'
import type { Role } from '../auth/roles.ts'

type FakeError = { code: string; message: string }
type Handler = (args: unknown) => { data?: unknown; error?: FakeError }

export interface FakeSupabaseOptions {
  /** Signed-in user; none by default. */
  session?: { userId: string; email: string } | null
  /** The signed-in user's role in `profiles`; `null` = no profile row. Default 'user'. */
  role?: Role | null
  /** Answers to `rpc(name, args)`, by function name. */
  rpc?: Record<string, Handler>
  /** Answers to `functions.invoke(name, { body })`, by Edge Function name. */
  functions?: Record<string, Handler>
  /** Rows returned by `from(table)`. `profiles` gets the session user's row unless given here. */
  tables?: Record<string, unknown[]>
  /**
   * Makes reads of a table fail with this error. Read on every query, so a
   * test can change the object (e.g. delete a key) to make later reads succeed.
   */
  tableErrors?: Record<string, FakeError>
}

export type FakeCall = { type: 'rpc' | 'invoke'; name: string; args: unknown }

export type FakeSupabase = SupabaseClient & { calls: FakeCall[] }

type FakeSession = { user: { id: string; email: string } } | null
type AuthListener = (event: string, session: FakeSession) => void

/**
 * Just enough of a Supabase client for the admin tests: auth (session, sign
 * out), `from(t).select().eq().maybeSingle()`, `rpc` and `functions.invoke`.
 * Nothing goes over the network; `rpc`/`invoke` calls are recorded in `calls`.
 */
export function createFakeSupabase(options: FakeSupabaseOptions = {}): FakeSupabase {
  const { role = 'user', rpc = {}, functions = {}, tableErrors = {} } = options
  let session: FakeSession = options.session
    ? { user: { id: options.session.userId, email: options.session.email } }
    : null
  const listeners = new Set<AuthListener>()
  const calls: FakeCall[] = []

  const tables: Record<string, unknown[]> = { ...options.tables }
  if (!tables.profiles && options.session && role !== null) {
    tables.profiles = [{ id: options.session.userId, email: options.session.email, display_name: null, role }]
  }

  const notify = (event: string) => {
    for (const listener of listeners) listener(event, session)
  }

  const answer = (handlers: Record<string, Handler>, name: string, args: unknown) => {
    const handler = handlers[name]
    if (!handler) return { data: null, error: { code: 'PGRST202', message: `unknown function ${name}` } }
    const { data = null, error = null } = handler(args)
    return { data, error }
  }

  const fake = {
    calls,
    auth: {
      getSession: vi.fn(async () => ({ data: { session }, error: null })),
      onAuthStateChange: vi.fn((listener: AuthListener) => {
        listeners.add(listener)
        return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } }
      }),
      signInWithOAuth: vi.fn(async () => ({ data: {}, error: null })),
      signInWithOtp: vi.fn(async () => ({ data: {}, error: null })),
      signOut: vi.fn(async () => {
        session = null
        notify('SIGNED_OUT')
        return { error: null }
      }),
    },
    from: (table: string) => query(tables[table] ?? [], () => tableErrors[table] ?? null),
    rpc: vi.fn(async (name: string, args?: unknown) => {
      calls.push({ type: 'rpc', name, args })
      return answer(rpc, name, args)
    }),
    functions: {
      invoke: vi.fn(async (name: string, invokeOptions?: { body?: unknown }) => {
        calls.push({ type: 'invoke', name, args: invokeOptions?.body })
        return answer(functions, name, invokeOptions?.body)
      }),
    },
  }
  return fake as unknown as FakeSupabase
}

/**
 * A PostgREST-like query over fixed rows: filters with `eq`/`in`, ends with
 * `maybeSingle`/`single` or `await`. `failure()` is checked when the query runs.
 */
function query(rows: unknown[], failure: () => FakeError | null) {
  const run = <T>(result: () => { data: T; error: FakeError | null }) => {
    const error = failure()
    return Promise.resolve(error ? { data: null, error } : result())
  }
  const builder = {
    select: () => builder,
    eq: (column: string, value: unknown) =>
      query(
        rows.filter((row) => (row as Record<string, unknown>)[column] === value),
        failure,
      ),
    in: (column: string, values: unknown[]) =>
      query(
        rows.filter((row) => values.includes((row as Record<string, unknown>)[column])),
        failure,
      ),
    order: (column: string, options?: { ascending?: boolean }) =>
      query(
        [...rows].sort((a, b) => {
          const left = String((a as Record<string, unknown>)[column] ?? '')
          const right = String((b as Record<string, unknown>)[column] ?? '')
          return (options?.ascending === false ? -1 : 1) * (left < right ? -1 : left > right ? 1 : 0)
        }),
        failure,
      ),
    maybeSingle: () => run(() => ({ data: rows[0] ?? null, error: null })),
    single: () =>
      run(() =>
        rows[0] === undefined
          ? { data: null, error: { code: 'PGRST116', message: 'no rows' } }
          : { data: rows[0], error: null },
      ),
    then: <T>(
      resolve: (result: { data: unknown[] | null; error: FakeError | null }) => T,
      reject?: (reason: unknown) => T,
    ) => run<unknown[] | null>(() => ({ data: rows, error: null })).then(resolve, reject),
  }
  return builder
}
