# opencode-billion-context

[上游项目](https://github.com/ranxianglei/billion-context) 在 OpenCode V2 下的薄适配入口（MIT）。
它提供模型主导的主动上下文压缩（ACP）：`compress` / `decompress` / `search_context` / `acp_status`
等工具由模型自行调用，把旧历史折叠为可检索、可恢复的分层摘要，长时间会话不必反复携带全部原文。

## 组成与边界

- 从上游 npm 包 `billion-context` 的 `exports["./server"]` 加载 V2 入口；本地适配层在工具转发前检查权限，不修改上游源码。
- **压缩在上游的本地代理中完成**：插件加载后自行拉起一个仅监听 `127.0.0.1` 的
  本地代理（自管理端口区，父进程退出即回收），模型请求经它转发到原 Provider。
- **版本固定**：上游版本由根 `package.json` + `package-lock.json` 锁定，
  安装器以 `npm ci --omit=dev` 还原。默认关闭上游的运行期版本自检与
  advisory 强制安装（`ACP_AUTO_UPDATE=0`、`BILI_ADVISORY_CHECK=0`，
  显式设置这两个环境变量时以你的值为准）；严重版本公告仍经 `/acp` 面板
  提示（只提示、不安装），版本修复随本包依赖升级进行。

## 启用前提（重要）

OpenCode 原生自动压缩与本插件**互斥**，同时开启会双重压缩、可能丢失压缩状态。
启用本组前需设 `"compaction": { "auto": false }`。全新安装会写入此设置；已有配置需要改写时，
交互安装先询问，非交互安装需显式传 `--allow-compaction-change`。改写前备份，拒绝则不安装本组。

## 安装

```bash
bash install.sh --only context                      # 交互确认后关闭原生自动压缩
bash install.sh --only context --allow-compaction-change   # 非交互显式授权
```

本组为独立可选组：不进入 `--all` / `--without` 的默认池，首次安装预选也不含它，
只在交互勾选或 `--only context` 显式点名时安装。

## 压缩授权

需要 OpenCode 2.0.31+ 的 `permission.assert` 和 `permission.hook`。缺少接口则拒绝加载。
直接提出“压缩已完成的讨论，保留当前需求”，核对弹窗中的消息范围，再允许本次调用。
`compress` 和 `absorb` 每次单独授权，即使之前选择了始终允许也会再次询问；拒绝不会转发。
搜索、状态和恢复不需要压缩授权。提示模型只在明确要求或接近上限时发起，但插件不能判断自然语言意图，
未要求时如出现弹窗可以拒绝。

仅当代理返回本轮同一会话的 `usage`，且 `contextTokens / contextLimit >= 90%` 时，
允许一次免确认调用。估算、状态缺失和已消费的高水位均需确认。上游可能因输出预留提前提醒；
提醒不放行，也不保证模型一定压缩。本策略约束本适配器注册的 V2 工具，不控制直接访问代理、其他客户端、
上游独立自动折叠或紧急截断。请勿另行启用 `autoFold` 或原生自动压缩。

新装且无上游配置时，安装器生成 `~/.config/opencode/billion-context-guarded.json`：

```json
{ "compress": { "requireNudge": false, "maxContextLimit": "90%", "nudgeGrowthTokens": 1000000 } }
```

该文件是独立的完整配置，不和上游配置合并。已有上游配置时安装器不覆盖、不遮蔽；如需解除
`requireNudge: true` 对手动操作的限制，复制原配置到上述路径并合并这三个字段，保留原路由。
显式 `BILI_CONFIG_FILE` 优先，其次为独立文件，最后为上游默认文件。修改后重启 OpenCode 服务。
`XDG_CONFIG_HOME` 可替换 `~/.config`。百万增长阈值用于减少日常提醒，不是授权阈值。

## 停用与回退

1. 从 `~/.config/opencode/opencode.jsonc`（或实际使用的 `opencode.json`）的 `plugins` 数组删除
   `./opencode-zh-bundle/plugins/opencode-billion-context` 条目；
2. 如需恢复 OpenCode 原生压缩，把 `compaction.auto` 改回 `true`（安装器改写前有
   `.bak.<时间戳>` 备份可参考）；
3. 重启 OpenCode。独立配置可留作下次使用；如需恢复上游配置选择，移走独立配置并重启。

以上步骤只停用插件，不撤销安装器补充的 `$schema` 等通用字段。如需逐字节还原原配置，先核对备份时间和安装后的修改；确认没有要保留的新设置后，再用对应的 `.bak.<时间戳>` 备份恢复。

压缩状态不写入本 bundle；上游的会话压缩状态在
`~/.local/share/billion-context/sessions/`，日志在
`~/.local/state/billion-context/bili.log`，其自身配置在
`~/.config/billion-context/billion-context.json`。这些目录归上游管理，
本 bundle 安装/卸载不动它们。

## 故障排查与兼容性

- 工具未出现：确认 `plugins` 中有本插件、bundle 依赖已安装，且 OpenCode 提供上述授权接口。重启服务后再检查 `acp_status`。
- 确认后仍提示 `requireNudge`：按[压缩授权](#压缩授权)核对配置文件优先级，修改后重启服务。
- 与本包其他插件并存：额度统计（opencode-quota-zh）会在自己的消息钩子里剥离
  报表消息。统计异常时请同时核对 `/quota_status` 与 `acp_status` 的统计口径。
- 若你的 Provider 请求被手写 `/bili/` 代理前缀接管，或另有 bili 启动器／
  `bili plugin install opencode` 安装的原生条目，**不要**再启用本组——
  两套压缩不能同时运行。
