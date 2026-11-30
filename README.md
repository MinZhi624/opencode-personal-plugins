# Min_Zhi整合包

额度、Token 用量、侧栏卡片与工程工作流的本地中文插件整合包。

## 包含内容

| 组 | 插件 | 用途 |
| --- | --- | --- |
| `workshop` | `mz-opencode-matt-workshop` | Drafter / Tinker / Foreman、四个 Worker、Workflow Skill、模型预设与网页编排台 |
| `sidebar` | 侧栏宿主、共享统计、额度后台与五组卡片 | 侧栏排列、显隐与额度／用量展示 |
| `alone` | `mz-gpt-reset-credits` | ChatGPT 重置卡查询与兑换 |

侧栏包含：

| 插件 | 用途 |
| --- | --- |
| `mz-opencode-sidebar-host-zh` | 卡片排列与显隐宿主 |
| `mz-opencode-session-data` | 共享会话统计（Token、费用、TPS） |
| `mz-opencode-quota-zh` | 额度后台与 `/quota` 窗口 |
| `mz-opencode-quota-card-zh` | 额度卡片 |
| `mz-opencode-session-overview-zh` | 上下文／会话概览卡片 |
| `mz-opencode-official-sidebar-zh` | 官方 MCP／待办替代卡片（安装时选择原生或替代） |
| `mz-opencode-subagent-card-zh` | 子代理卡片 |
| `mz-opencode-skill-panel` | 技能卡片 |

各插件的安装、配置与行为细节见 `plugins/<目录>/README*`。

## 安装

需要 Node.js 与 npm（推荐 26.4+）、OpenCode；`alone` 组的重置卡插件另需 Python 3.10+。

Linux / macOS / WSL：

```bash
bash install.sh                 # ↑↓ 移动、空格勾选、Enter 确认
bash install.sh --all           # 全量安装
bash install.sh --only workshop,sidebar
bash install.sh --only sidebar --cards subagents,skill
```

Windows PowerShell：

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\install.ps1                   # 或 --all / --only workshop,sidebar
```

侧栏组用同一列表勾选卡片：勾选任意卡片会自动带上宿主、额度后台与共享统计；`--cards none` 只装侧栏基础，省略时默认全部卡片。`--cards official` 安装官方 MCP／待办替代组，并在 `cli.json` 写入对应原生卡片禁用指令。之后需要切换回原生时，重新运行安装器或手动调整 `cli.json` 的 `plugins` 指令；`/sidebar_setting` 不再提供切换页。非交互环境请显式使用 `--all`、`--only` 或 `--without`。

安装器只补缺失的配置条目与键，保留已有设置和注释，写前备份为 `.bak.<时间戳>`。升级自旧聚合侧栏时，需要手动删除 `cli.json` 中的旧聚合入口，不能与新宿主、卡片同时加载。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `/quota` | 额度与用量窗口 |
| `/sidebar_setting` | 侧栏卡片设置：管理卡片顺序、显隐与外观 |
| `/preset` | 模型预设：选择，或带名字直接应用 |
| `/web-preset` | 网页编辑模型预设 |
| `/gpt-reset-credits` | 查询重置卡；带“兑换”参数表示确认兑换 |

侧栏直接排序／显隐命令见宿主插件 README。

## 更新

从源码生成运行包时，`npm run stage:runtime` 会预编译 TUI 的 TypeScript／TSX，减少每次打开 OpenCode 时的现场编译开销。新窗口从 JS 入口加载，旧 TS／TSX 文件保持原样以兼容旧入口；模型预设、额度查询与侧栏功能不变。

关闭 OpenCode，重新运行安装器，然后重启。配置会自动合并；减少组件或卡片后，bundle 保留文件，但已有配置条目不会自动删除，需手动从 `opencode.jsonc` / `cli.json` 的 `plugins` 数组移除。

### 已删除「用户节点」卡片的旧安装

本版本已移除 `opencode-user-timeline-zh`（官方侧栏已提供同类能力）。从旧版本升级时请手动清理：

1. 在 `cli.json` 的 `plugins` 数组删除 `opencode-user-timeline-zh` 条目。
2. 在同一个 `cli.json` 的 `sidebarCards.order` 中删除 `"timeline"`。
3. 删除目录 `~/.config/opencode/opencode-zh-bundle/plugins/opencode-user-timeline-zh/`。

不清理时旧条目会指向已不存在的包，可能导致启动时报插件加载失败。

## 卸载

从 `opencode.json(c)` 和 `cli.json` 的 `plugins` 列表删除本包条目，删除：

```text
~/.config/opencode/opencode-zh-bundle/
```

然后重启 OpenCode。

## 数据与安全

- 配置目录：`~/.config/opencode/`
- 会话数据库（只读）：`${XDG_DATA_HOME:-~/.local/share}/opencode/opencode.db`
- 不包含、不提交 API key、OAuth token、cookie 或会话数据库；不要分享认证文件或未经检查的调试输出。

## 上游

| 项目 | 本包相关部分 |
| --- | --- |
| [opencode-quota](https://github.com/slkiser/opencode-quota) | 额度、价格与估算逻辑 |
| [OpenCode SubAgent Magazine](https://github.com/Hotakus/opencode-subagent-magazine) | 子代理监控与持久化 |
| [opencode-enhanced-sidebar](https://github.com/nt-cubic/opencode-enhanced-sidebar) | 旧增强侧栏的界面来源 |
| [opencode-plugins](https://github.com/arandevcode/opencode-plugins) | 额度卡片与 CLI |
| [Matt Pocock Skills](https://github.com/mattpocock/skills) | Workshop 的 Workflow Skill |
| [models.dev](https://models.dev/) | API 标价目录 |

## 文档

- 各插件：`plugins/*/README*.md`
- 上游来源与许可证：[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

## 许可证

本包按 [MIT](LICENSE) 授权；上游项目保留各自许可证。
