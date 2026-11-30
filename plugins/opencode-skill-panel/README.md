# mz-opencode-skill-panel

侧栏「技能」卡片：显示当前会话已加载／调用的 skill，按最近使用排序，重复调用显示 `×N`。

```
▼ 技能
▸ research
▸ learning ×2
```

## 用法

- 点击标题行折叠／展开；折叠时显示已加载数量。
- 注册为宿主卡片 `skill`，位置与显隐由 `sidebarCards.order/hidden` 控制；需要同时启用 `mz-opencode-sidebar-host-zh`。
- 扫描失败时显示“技能用量读取失败”，保留上次成功结果，不伪装成未加载。

## 配置

```json
{
  "package": "./opencode-zh-bundle/plugins/opencode-skill-panel",
  "options": {
    "skillPanelMaxUsed": 8,
    "skillPanelDefaultOpen": true
  }
}
```

| 选项 | 默认 | 说明 |
| --- | --- | --- |
| `skillPanelMaxUsed` | `8` | 最多显示条数，新输入范围 `0–50`；`0` 表示不列项目。已有更大的值继续按原值读取 |
| `skillPanelDefaultOpen` | `true` | 默认是否展开 |

两项也可在 `/sidebar_setting` 的技能页调整，写回同一个条目。只扫描最近 10 页 × 200 条消息，超长会话只覆盖最近部分。
