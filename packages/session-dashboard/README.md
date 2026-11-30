# 会话仪表盘 (session-dashboard)

在侧边栏加一个「会话仪表盘」入口，把当前 profile 里的所有会话按工作区分区浏览：
正在跑的任务和等你处理的会话排在最前，其余按最近活动排序。点卡片进入该会话，
会话头部左上角出现返回按钮，回到仪表盘。

- 包名：`@local/session-dashboard`
- 宿主侧：`index.js` 只导出空的 `apply()`，不注册任何 Host 服务
- 客户端：`client.js` 是唯一的渲染实现，通过标准 selector hook
  （`useSessions`、`useSessionStatus`、`useWorkspaces`）跟随实时会话日志与工作区注册表，
  不轮询、不订阅额外服务

## 界面

仪表盘从侧边栏面板列表里的图标打开，注册在三个位置：

| 位置 | 作用 |
|---|---|
| `main` | 仪表盘主页面（`PANEL_ID = 'dashboard'`） |
| `sidebar.panellist` | 侧边栏的入口图标 |
| `conversation.header.leading` | 从仪表盘进入会话后，头部左侧的返回按钮 |

进入任一会话后可点头部的「回到会话 / 仪表盘」在会话与仪表盘之间切换。

## 排序逻辑

**顶部「最近任务」条**：24 小时内动过的会话（`RECENT_WINDOW_MS`），
置顶会话无条件排在最前，不看时间。

**工作区分区**：会话按所属工作区归组，分区头部显示工作区名、上级路径和会话数；
默认工作区（自动创建的第一个工作区）显示为本地化标题「默认工作区」。

分区内排序优先级：

1. 置顶（`pinnedSessionIds`）
2. 等待你处理 —— 顺序是「等待确认计划」→「等待回答」→「等待审批」（`PENDING_RANK`）
3. 运行中
4. 空闲 / 已完成

已归档的会话（`archivedSessionIds`）不出现在列表里。

## 交互

- **点卡片**：打开该会话；打开失败（会话已被归档或删除）时页面顶部显示一条提示，6 秒后消失
  （`NOTICE_TTL_MS`）。
- **右键卡片**：弹出宿主自带的会话菜单（重命名 / 归档 / 置顶 / 分叉等）。本插件只负责提供
  触发属性（`contextMenu.getTriggerProps`），这些操作仍由宿主实现，插件不自己改会话状态。
- **展开 / 收起**：每个工作区分区默认最多显示 6 张卡片（`PAGE_LIMIT`），超出部分用「展开全部」展开，
  再点「收起」收回。
- **新建会话**：分区头部的「在 {工作区} 中新建会话」直接在该工作区起一个新会话。
- **时间**：卡片右下角是相对时间（刚刚 / N 分钟前 / N 小时前 / 昨天 / N 天前），
  页面挂载期间每分钟刷新一次（`TIME_TICK_MS`）。

## 安装

```
插件 → 添加插件 → 选择本地目录：<workspace>\session-dashboard-bundle
```

安装后属于当前 profile，对所有会话生效并在重启后保留。安装完刷新页面即可在侧边栏看到入口。

## 注意

- 纯前端插件：`dsh.client.platform` 是 `web`，注入
  `dsh-client-ui-conversation`、`dsh-client-ui-layout`、`dsh-client-ui-sidebar`、
  `dsh-client-ui-workspace` 四个客户端包。
- 样式全部用 `--dsw-alias-*` / `--dsh-*` 主题变量，跟随深浅色主题与字号设置，不写死颜色。
- 卡片上的状态点、标签、置顶图标都带 `aria-label` 与 `title`，键盘可用焦点环
  （`FOCUS_RING`）。
