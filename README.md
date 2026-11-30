# DSH Plugins

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）的插件集合。每个插件是一个独立的 bundle 包，放在 `packages/` 下，可以单独安装。

| 插件 | 包名 | 作用 |
|---|---|---|
| [会话仪表盘](packages/session-dashboard) | `@local/session-dashboard` | 侧边栏入口，按工作区分区浏览全部会话，运行中 / 等你处理的排最前 |
| [输入历史回填](packages/input-history) | `@local/input-history` | 输入框里 `Alt+↑` 回填上一条已发送的消息，`Alt+↓` 往回翻 |

## 安装

插件是**按路径安装**的 bundle，不走 npm 发布，所以每个包的 `name` 保持 `@local/*`、并标记 `private: true`。

```bash
git clone https://github.com/Mapotato-Ma/dsh-plugins.git
```

然后在 DSH 里：

```
插件 → 添加插件 → 选择本地目录
```

选中 `packages/<插件目录>` 即可。也可以让 agent 装：

```
把 https://github.com/Mapotato-Ma/dsh-plugins 克隆下来，
用 plugin_manager install_bundle 安装 packages/session-dashboard
```

安装后的插件属于当前 profile，对所有会话生效并在重启后保留。

## 结构

```
dsh-plugins/
├── packages/
│   ├── session-dashboard/
│   │   ├── package.json        # dsh.bundle.patch + dsh.client 声明
│   │   ├── cordis.patch.yml    # 往 loader 里 insert 一行
│   │   ├── index.js            # Host 半个（这里都是空 apply）
│   │   ├── client.js           # 浏览器半个，全部渲染逻辑
│   │   ├── locale/{zh,en}.json # 插件页显示的标题与描述
│   │   ├── icon.svg
│   │   ├── README.md
│   │   └── docs/DETAIL.md      # 可选：插件详情页正文
│   └── input-history/
└── pnpm-workspace.yaml
```

### 为什么 Host 半个是空的

`session-dashboard` 和 `input-history` 都是纯前端插件：数据来自客户端已有的
`useSessions` / `useWorkspaces` / `useInput` 这些 selector hook，不需要 Host 侧提供服务，
也不需要 agent tool。所以 `index.js` 只导出空的 `apply()`，`dsh.client.platform` 是 `web`。

### 加一个新插件

1. 在 `packages/` 下建目录，放 `package.json`、`cordis.patch.yml`、`index.js`、`client.js`、
   `locale/{zh,en}.json`、`icon.svg`。
2. `package.json` 里 `name` 用 `@local/<名字>`，`exports` 暴露 `./client`、`./locale/*.json`、`./icon`，
   `dsh.bundle.patch` 指向 `cordis.patch.yml`，`dsh.client.inject` 列出要用的客户端包。
3. 顺手加一份 `README.md` 说明它做什么、装在哪、有什么限制。
4. 在本仓库根目录 `pnpm install`，然后按上面的方式安装。

## 已知限制

- 两个插件目前都只写死了中英文：`locale/zh.json` 和 `locale/en.json`。
- `input-history` 的 `Alt+↑` / `Alt+↓` 默认键只在 Desktop 端（Windows / macOS）生效；
  网页标签页里要自己去快捷键设置里绑。
- `input-history` 的历史存在浏览器 `localStorage`（`dsh.input-history.v1.*`），清站点数据即丢失。
- 输入历史的记录只看**发送成功**的消息，编辑后没发的不会入库。

## 许可

MIT，见 [LICENSE](LICENSE)。
