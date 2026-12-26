import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWindow, type Page } from './index.ts'

const id = (s: string) => s

test('a late page cannot overwrite a newer search, even if the loader ignores abort', async () => {
  const slow = Promise.withResolvers<Page<string>>()
  const list = createWindow<string>(async query =>
    query === 'old' ? slow.promise : { items: ['new'], next: null }, id)
  const first = list.search('old')
  await list.search('new')
  slow.resolve({ items: ['old'], next: '2' })
  await first
  assert.deepEqual(list.snapshot(), { query: 'new', items: ['new'], loading: false, done: true })
})

test('an obsolete failure cannot reset the active request lock', async () => {
  const old = Promise.withResolvers<Page<string>>()
  const fresh = Promise.withResolvers<Page<string>>()
  const list = createWindow<string>(query => query === 'old' ? old.promise : fresh.promise, id)
  const first = list.search('old')
  const second = list.search('new')
  old.reject(new Error('cancelled'))
  await first
  assert.equal(list.more(), second)
  fresh.resolve({ items: [], next: null })
  await second
})

test('overlapping pages update in place and stop at the last page', async () => {
  let calls = 0
  const list = createWindow<string>(async (_, cursor) => {
    calls++
    return cursor ? { items: ['a2', 'c'], next: null } : { items: ['a1', 'b'], next: '2' }
  }, s => s.charAt(0))
  await list.search('')
  await Promise.all([list.more(), list.more()])
  await list.more()
  assert.deepEqual(list.snapshot().items, ['a2', 'b', 'c'])
  assert.equal(calls, 2)
})

test('retry uses the failed cursor without losing previous rows', async () => {
  const cursors: (string | null)[] = []
  const list = createWindow<string>(async (_, cursor) => {
    cursors.push(cursor)
    if (cursors.length === 2) throw new Error('offline')
    return cursor === null ? { items: ['a'], next: '' } : { items: ['b'], next: null }
  }, id)
  await list.more()
  await assert.rejects(list.more(), /offline/)
  assert.deepEqual(list.snapshot().items, ['a'])
  await list.more()
  assert.deepEqual(cursors, [null, '', ''])
})

test('reject a cursor loop before appending the offending page', async () => {
  const list = createWindow<string>(async (_, c) => ({
    items: [c ?? 'first'], next: c === 'a' ? 'b' : 'a'
  }), id)
  await list.more()
  await list.more()
  await assert.rejects(list.more(), /cycle/)
  assert.deepEqual(list.snapshot().items, ['first', 'a'])
})
