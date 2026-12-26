# Async Pagination Engine | 异步分页加载

我把搜索列表里最容易出错的部分单独写成了一个 TypeScript 模块：**切换关键词时不混入旧结果，重复点“加载更多”只发一次请求，翻页失败后还能从原来的位置继续。**

[看实现](index.ts) · [运行示例](example.ts) · [查看测试](index.test.ts)

## 为什么清空列表还不够？

假设我先搜「雨」，马上又改搜「晴」。第二次搜索先返回，屏幕上已经是「晴天」了。这时第一次请求才结束，如果直接把结果追加进去，「雨夜」又会冒出来。

```mermaid
sequenceDiagram
    participant U as 搜索框
    participant L as 列表
    participant S as 数据源
    U->>L: 搜索「雨」
    L->>S: 请求 A
    U->>L: 改搜「晴」
    L->>S: 请求 B
    S-->>L: B 先返回「晴天」
    L-->>U: 显示「晴天」
    S-->>L: A 后返回「雨夜」
    Note over L: A 属于上一轮，忽略结果
```

我给每轮搜索单独保存列表、翻页位置和正在进行的请求。切换搜索时先创建新的一轮，再通知旧请求取消。即使数据源不支持取消，旧请求也改不了新列表，包括它最后返回的错误。

## 跑一次看看

使用 Node.js 22.18 或更高版本。在仓库目录执行下面两条命令，不用安装依赖。

```sh
npm run demo
npm test
```

示例里有四首虚构的曲子，每页两首。搜「雨」后，同时触发两次“加载更多”：

```text
第一页： [ '雨夜', '雨后' ]
连续加载两次： [ '雨夜', '雨后', '山雨' ]
总请求数： 2
```

第一次请求拿到首页。后两次调用共用同一个请求，所以一共只发了两次。

## 接到自己的列表里

下面用本地数组模拟两页结果。这里的 `cursor`（游标）可以理解为一张书签：数据源告诉我下次从哪里接着读，列表只负责把书签传回去。

```ts
import { createWindow } from './index.ts'

const list = createWindow<{ id: string; title: string }>(
  async (_query, cursor) => cursor === null
    ? { items: [{ id: 'a', title: '雨夜' }], next: 'page-b' }
    : { items: [{ id: 'b', title: '雨后' }], next: null },
  song => song.id
)

await list.search('雨')
await Promise.all([list.more(), list.more()])
console.log(list.snapshot().items.map(song => song.title)) // ['雨夜', '雨后']
```

| 调用 | 作用 |
| --- | --- |
| `createWindow(load, key)` | 传入取数函数和稳定的唯一标识。真实请求可以把第三个参数 `signal` 传给 `fetch`。 |
| `search(query)` | 开始新查询并加载第一页。即使关键词相同，也会重新开始。 |
| `more()` | 加载下一页。失败时由调用方处理错误，再调一次即可重试。 |
| `snapshot()` | 读取当前关键词、列表、加载状态和结束标记。 |

## 我特意测了哪些情况？

同一条记录出现在两页时，我用新内容更新它，但保留原位置，避免列表跳动。只有 `next: null` 才表示结束；如果服务端反复给出相同的翻页位置，模块会在追加这页之前报错。

[测试](index.test.ts)用手动控制的 Promise 让旧请求最后返回，不需要靠延时碰运气。这个模块只管理当前查询，不负责渲染、搜索防抖或缓存淘汰。结果特别多时，页面仍需要考虑内存占用。
