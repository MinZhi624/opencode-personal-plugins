# 第三方来源与许可证

本发布包保留各组成部分随附的许可证文本；安装时通过 npm 下载的依赖不打包在发布目录中，其许可证位于安装后的 `node_modules` 内。

## opencode-quota-zh

- 基于 `@slkiser/opencode-quota` 的中文 Fork。
- 原项目及本地副本声明为 MIT。
- 许可证：`plugins/opencode-quota-zh/LICENSE`。

## opencode-enhanced-sidebar-zh

- 子代理监控代码源自 `opencode-subagent-magazine`。
- 成本和 models.dev 定价逻辑源自 `@slkiser/opencode-quota`。
- 相关许可证位于 `plugins/opencode-enhanced-sidebar-zh/LICENSES/`。

## opencode-official-sidebar-zh

- 待办解析逻辑（`parseTodos` / `todoMarker` / `sessionTodos`）改写自 OpenCode TUI v2 的 `packages/tui/src/util/todo.ts`。
- 上游使用 MIT 许可证；许可证文本随逻辑保留在 `plugins/opencode-official-sidebar-zh/src/todo.ts` 文件头。
- 本包只移植上述小工具，并把上游私有类型替换为本地结构化类型；MCP／待办卡片接入本套侧栏宿主。

## opencode-user-timeline-zh

- 基于 `opencode-user-timeline` 0.2.3（commit `f1364dd`）移植，接入本套侧栏宿主。
- 上游使用 MIT 许可证；许可证文本：`plugins/opencode-user-timeline-zh/LICENSE`。
- 本包修改了侧栏出口、显隐归属、主题配色与卡片控制接入；跳转逻辑保留上游实现。

## opencode-matt-workshop

- `skills/` 是 Matt Pocock 全部 promoted engineering 与 productivity skills 的适配版本（上游 v1.2.3）。
- 上游 skills 使用 MIT 许可证。
- 许可证：`plugins/opencode-matt-workshop/licenses/MATT-POCOCK-SKILLS-LICENSE`。
- Workshop 适配层原目录未声明独立许可证；本包不替其补充或推定许可证。

## opencode-ssh-workshop

- 基于 `PedroKlein/opencode-ssh-session` v0.3.0（commit `c1c9d7c`）的 OpenCode V2 兼容扩展。
- 上游快照保留于 `plugins/opencode-ssh-workshop/vendor/opencode-ssh-session/`，来源与摘要见同目录 `upstream-provenance.json`。
- 原项目及本地副本声明为 MIT。
- 许可证：`plugins/opencode-ssh-workshop/LICENSE`（Copyright (c) 2026 Pedro Klein）。
- 上游为 V1 插件，不会被加载；V2 实现在 `src/` 中复用其会话层并适配 Node 进程接口。
- 远端命令权限检查使用 `tree-sitter-bash` 预编译 wasm 解析 Bash 语法；
  来源、版本与完整性记录见 `plugins/opencode-ssh-workshop/grammar/README.md`。上游
  [tree-sitter-bash](https://github.com/tree-sitter/tree-sitter-bash) 及运行时
  [web-tree-sitter](https://github.com/tree-sitter/tree-sitter) 均为 MIT。
  Bash grammar 完整许可证见 `plugins/opencode-ssh-workshop/grammar/LICENSE`；
  运行包中的来源记录与许可证位于该插件的 `dist/grammar/`。

## gpt-reset-credits

- 本地 OpenCode 插件，使用用户自己的 OpenCode/Codex 登录凭证访问 ChatGPT 重置卡接口。
- 本发布包不包含 access token、cookie、认证文件或账户数据。

## opencode-billion-context

- 上下文压缩能力来自 `billion-context`（<https://github.com/ranxianglei/billion-context>，MIT），
  以 npm 依赖形式安装（版本由根 `package-lock.json` 锁定），不随发布目录打包；
  其许可证文本位于安装后的 `node_modules/billion-context/`。
- `plugins/opencode-billion-context/` 适配上游 OpenCode V2 入口，增加本地压缩授权检查、独立配置选择和版本固定的默认环境值，不含上游源码副本。
- 本包改动：不修改上游压缩逻辑；新增 context 可选安装组与 compaction.auto 改写授权流程。
