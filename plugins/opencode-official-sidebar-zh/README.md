# mz-opencode-official-sidebar-zh

侧栏「MCP」与「待办」卡片：以宿主卡片替换 OpenCode 内置的 `opencode.sidebar.mcp` / `opencode.sidebar.todo`，外观与开合方式沿用本套侧栏。

```
▼ MCP
• context7          已连接
• filesystem        需登录

▼ 待办
[✓] 梳理需求
[•] 实现侧栏卡片
[ ] 补充验证
```

## 替换关系

| 内置卡片 | 本插件卡片 ID | 标题 |
| --- | --- | --- |
| `opencode.sidebar.mcp` | `official.mcp` | MCP |
| `opencode.sidebar.todo` | `official.todo` | 待办 |

两张卡通过 `mz-opencode-sidebar-host-zh` 的注册接缝接入；宿主缺席时排队，绝不自绘侧栏。插件 id 为 `opencode-official-sidebar-zh`。

原生或替代是安装级选择：`cli.json` 的 `plugins` 指令决定显示 OpenCode 自带卡片还是本插件卡片，`/sidebar_setting` 不再提供切换页。插件只读取会话与 MCP 数据，**从不写入 `cli.json`**；顺序、显隐与外观由宿主设置保存。

## 行为

### MCP

- 列表来自当前会话所在 location 的 `mcp.server.list`；为空时整张卡隐藏。
- 状态点与文案：已连接 / 连接中 / 失败 / 已禁用 / 需登录，颜色取主题反馈色。
- 点击服务器行等价于执行 `mcp.list` 命令，打开官方 MCP 对话框，不复制私有对话框实现。
- 点击标题行折叠；折叠时显示 `(N 活跃[, M 错误])`（错误含失败与需登录）。

### 待办

- 取 revert 边界之前最近一次已完成的 `todowrite` 调用，数据来自 `session.message.list`。
- 列表为空时整张卡隐藏；点击标题行折叠，折叠且超过 2 项时显示剩余数量。
- `in_progress` 用警告色，`cancelled` 用弱化色并加删除线，其余用次要色；内容按词换行。

两张卡的开合状态分别保存在宿主 storage 的 `mcp-view`、`todo-view`，默认展开。

## 外观

通过 `useSidebarDisplay("official.mcp")` / `useSidebarDisplay("official.todo")` 读取宿主外观：标题、正文、次要文字、分隔线颜色，以及缩进、行距、标题分隔线。未设置的项回退到 OpenCode 主题。

## 安装

在 `~/.config/opencode/cli.json` 增加本插件条目（与宿主并列）：

```json
{
  "package": "./opencode-zh-bundle/plugins/opencode-official-sidebar-zh",
  "options": {}
}
```

同时需要启用 `mz-opencode-sidebar-host-zh`。

## 许可证

`src/todo.ts` 改写自 OpenCode TUI 的 `packages/tui/src/util/todo.ts`（TUI v2.1.2，MIT License，Copyright (c) 2025 opencode），仅保留 `parseTodos`、`todoMarker`、`sessionTodos` 三个小工具；许可证全文见该文件头注释。
