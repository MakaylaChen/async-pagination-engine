export type Page<T> = { items: readonly T[]; next: string | null }
export type Loader<T> = (query: string, cursor: string | null, signal: AbortSignal) => Promise<Page<T>>

export function createWindow<T>(load: Loader<T>, key: (item: T) => string) {
  const session = (query: string) => ({
    query,
    cursor: null as string | null,
    seen: new Set<string>(),
    rows: new Map<string, T>(),
    abort: new AbortController(),
    pending: undefined as Promise<void> | undefined,
    done: false
  })
  let current = session('')

  async function advance(s: typeof current) {
    try {
      const page = await load(s.query, s.cursor, s.abort.signal)
      if (s !== current) return
      if (page.next !== null && s.seen.has(page.next)) {
        throw new Error('Cursor cycle')
      }

      // Compute every key before committing any part of the page.
      const entries = page.items.map(item => [key(item), item] as const)
      for (const [id, item] of entries) s.rows.set(id, item)
      s.cursor = page.next
      if (page.next === null) s.done = true
      else s.seen.add(page.next)
    } catch (error) {
      if (s === current) throw error
    }
  }

  function more(): Promise<void> {
    const s = current
    if (s.done) return Promise.resolve()
    if (!s.pending) {
      s.pending = advance(s).finally(() => { s.pending = undefined })
    }
    return s.pending
  }

  return {
    more,
    search(query: string) {
      const old = current
      current = session(query)
      old.abort.abort()
      return more()
    },
    snapshot() {
      return {
        query: current.query, items: [...current.rows.values()],
        loading: !!current.pending, done: current.done
      }
    }
  }
}
