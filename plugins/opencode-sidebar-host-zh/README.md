# mz-opencode-sidebar-host-zh

侧栏宿主：负责卡片的注册、排列与显隐。不读取会话统计或 Provider 凭据；卡片业务仍由各自插件拥有。

## 配置

在 `~/.config/opencode/cli.json` 保留唯一宿主条目：

```json
{
  "package": "./opencode-zh-bundle/plugins/opencode-sidebar-host-zh",
  "options": {
    "sidebarCards": {
      "order": ["sessionOverview", "timeline", "quota", "subagents", "skill"],
      "hidden": [],
      "bar": "blocks",
      "bars": { "quota": "line" }
    }
  }
}
```

`order` / `hidden` 使用卡片 ID，不是目录名。未加载或隐藏的卡片保留位置；新注册卡片默认追加到末尾。

## 命令

| 命令 | 用途 |
| --- | --- |
| `/sidebar-cards` | 统一窗口：排列、显隐、整体进度条样式与单卡覆盖、各卡片设置 |
| `/sidebar-host-show` `hide` `up` `down` `<卡片ID>` | 直接修改并即时保存 |
| `/sidebar-host-status` | 查看文件路径、来源、可写状态与实际顺序 |
| `/sidebar-host-import` | 导入旧宿主的 storage 设置 |

`/sidebar-cards` 按页维护草稿：编辑即时预览，显式保存才写入；有未保存修改时关闭或切页会询问。直接命令与窗口草稿是两套语义。

## 进度条形状

可选 `blocks`、`shades`、`line`、`squares`、`dots`、`none`。优先级：单卡覆盖 > 整体形状 > 卡片自身设置。只影响本套侧栏，不改变百分比含义。

## 写入与冲突

配置写回只定位宿主条目，保留其他插件、选项和注释，使用临时文件原子替换。文件不可解析、宿主条目不唯一、符号链接或 `OPENCODE_CLI_CONFIG_CONTENT` 已设置时拒写并给出手动片段。异常退出遗留 `cli.json.sidebar-host.lock` 时，关闭全部 TUI 后删除锁文件，不要删除 `cli.json`。

## 第三方卡片

接入方式见 [INTEGRATION.md](INTEGRATION.md)。宿主缺席时卡片排队；相同 ID 的不同 owner 与不兼容版本会被拒绝。
