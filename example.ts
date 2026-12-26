import { createWindow } from './index.ts'

const records = ['雨夜', '雨后', '晴天', '山雨']
let requests = 0
const list = createWindow<string>(async (query, cursor) => {
  requests++
  const found = records.filter(title => title.includes(query))
  const start = Number(cursor)
  const end = start + 2
  return { items: found.slice(start, end), next: end < found.length ? String(end) : null }
}, title => title)

await list.search('雨')
console.log('第一页：', list.snapshot().items)
await Promise.all([list.more(), list.more()])
console.log('连续加载两次：', list.snapshot().items)
console.log('总请求数：', requests)
