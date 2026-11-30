# 输入历史回填 (input-history)

输入框里按 <kbd>Alt</kbd>+<kbd>↑</kbd> 把上一条**已发送**的消息回填进来，连按继续往前翻；
<kbd>Alt</kbd>+<kbd>↓</kbd> 往回翻，翻过最新一条后恢复你原来写的内容。
每个会话各自保留最近 20 条，只存在当前浏览器里。

- 包名：`@local/input-history`
- 宿主侧：`index.js` 只导出空的 `apply()`
- 客户端：`client.js` 全部逻辑；注入 `dsh-client-locale`、`dsh-client-shortcuts`、`dsh-client-ui-conversation`
- 详细机制（提交阶段记录法、游标、存储键、边界情况）：[docs/DETAIL.md](docs/DETAIL.md)

## 安装

```
插件 → 添加插件 → 选择本地目录：<本仓库>/packages/input-history
```

## 注意

- 默认键只对 Desktop 端（Windows / macOS）生效；网页标签页要在快捷键设置里手动绑。
- 历史存在 `localStorage` 的 `dsh.input-history.v1.*`，清站点数据即丢失。
