# 输入历史回填

在输入框里按 <kbd>Alt</kbd>+<kbd>↑</kbd> 把上一条**已发送**的消息回填进输入框，
连续按可以继续往前翻；<kbd>Alt</kbd>+<kbd>↓</kbd> 往回翻，翻过最新一条后恢复你原来写的内容。
每个会话各自保留最近 20 条，只存在当前浏览器里。

## 工作原理

输入框的草稿归 shell 的 Lexical 编辑器所有，公开的 slot 面 `inputActions.setDraft(text)`
能整体替换草稿。所以这个插件只做两件事：记录真正发出去的内容，以及在编辑器有焦点时提供命令。

### 记录：看提交阶段

已发布的 input 状态暴露了 submit plane。`phase === 'sending'` 时草稿里仍然是正在发送的文本，
发送成功后草稿被清空。插件观察这个「`sending` → 非 `sending` 且草稿已清空」的转变来记下
被接受的消息；被拒绝的发送不会清空草稿，因此什么都不会记录。同一个文本连续发送只记一次。

- 每条会话最多 20 条（`MAX_ENTRIES`）
- 浏览器里最多保留 50 个会话的记录（`MAX_SESSIONS`），按最近使用淘汰最旧的那些

### 回填：两个命令 + 一个游标

在 shortcuts 注册表里注册两个命令（只给 `desktop:windows` / `desktop:macos` —— 其他平台
注册表把方向键保留作别用）：

| 命令 id | 默认快捷键 | 说明 |
|---|---|---|
| `input.history.previous` | `Alt+ArrowUp` | 回填上一条 |
| `input.history.next` | `Alt+ArrowDown` | 回填下一条 / 恢复原草稿 |

每个会话一个游标（`{ index, snapshot, filled }`）：第一次回填记下你原本写的草稿（`snapshot`），
翻到最后一条之后再按 <kbd>Alt</kbd>+<kbd>↓</kbd> 就把 `snapshot` 还回去。

回填后草稿里就是历史文本，因此不能靠「草稿非空」判断用户是否在翻历史——游标记住
`filled`（上次由插件填进去的文本），只有当前草稿**等于** `filled` 时才允许继续翻。
用户自己改了字，游标失效，重新从最新一条开始。

### 只在合适的时机接管按键

Desktop 的原生键盘桥接会在本地控件之前派发命令，并且跳过 region 过滤，所以 `resolve()`
必须自己防御：目标不是我们的输入框、草稿里有用户自己写的内容、或者输入框处于非 `plain` 阶段
（例如正在等审批）时，一律返回 `{ status: 'pass' }`，把按键让出去。

## 存储

用 `localStorage`，键前缀 `dsh.input-history.v1.`：

- `dsh.input-history.v1.session.<sessionId>` —— 该会话的历史数组
- `dsh.input-history.v1.index` —— 保留哪些会话的索引（最多 50 条）

storage 不可用或写满时不报错：内存里的列表在这次页面生命周期内照常工作，只是不持久化。

## 已知边界

- 记录的是**发送成功**的文本，编辑后未发送的内容不会被记下来。
- 历史按会话隔离，不会跨会话串。
- 清浏览器 storage 会清掉历史。
- 如果将来某个版本把 `Alt+ArrowUp` 占用了，注册会抛冲突异常；插件捕获后打一条
  `console.warn`，不会让整个客户端 bundle 挂掉。
