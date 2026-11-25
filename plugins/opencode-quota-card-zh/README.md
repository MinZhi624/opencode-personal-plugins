# mz-opencode-quota-card-zh

侧栏「额度」卡片。向 `mz-opencode-sidebar-host-zh` 注册稳定身份 `quota`，内容是 Quota v6 原生侧栏面板的本地 Adapter。

## 安装

在 `cli.json` 的 `plugins` 中加入（宿主需同时启用）：

```json
"./opencode-zh-bundle/plugins/opencode-quota-card-zh"
```

额度后台 `mz-opencode-quota-zh` 独立启停：它提供 `/quota` 与服务端 RPC；本卡片只负责展示，不注册命令、不复制额度设置。

## 状态

| 状态 | 含义 |
| --- | --- |
| 原生面板 | 桥接宿主已发布且有快照 |
| 暂不可用 | 未检测到 `mz-opencode-quota-zh` 的 TUI 入口 |
| 额度后台未启用 | RPC 返回 `disabled`，启用后台后可重试 |
| 额度查询失败 | 原样显示原因，不伪装成零额度 |
| 暂无响应 | 客户端超时，可点「重试」 |

隐藏卡片、禁用卡片插件、停用额度后台是三种独立操作；前两者不影响 `/quota`。

## 设置入口

卡片在 `/sidebar_setting` 的额度页提供「打开原生额度设置」动作，跳到 `/quota_settings`。侧栏专属进度条形状只影响本卡片，不改写 `/quota` 报表、状态栏或其他展示位置。

## 依赖

- `mz-opencode-sidebar-host-zh`：卡片宿主。
- `mz-opencode-quota-zh`：额度后台与原生面板桥接。
