# mz-opencode-user-timeline-zh

侧栏「用户节点」卡片：列出当前会话的用户消息，支持滚轮浏览与点击定位。基于 [`opencode-user-timeline`](https://github.com/huahai0202/opencode-user-timeline)（MIT）移植。

## 用法

- 注册为宿主卡片 `timeline`，位置与显隐由 `/sidebar-cards` 或宿主 `order/hidden` 控制。
- 默认显示 8 行；跨天会话显示日期，单日只显示 `HH:MM`。
- 点击节点复用宿主导航定位；历史消息尚未加载时先显示定位遮罩。
- 标题行可折叠，折叠状态由插件自己的 storage 保存。

## 配置

```json
{
  "package": "./opencode-zh-bundle/plugins/opencode-user-timeline-zh",
  "options": { "visibleRows": 8, "scroll": true }
}
```

`visibleRows` 范围 3–20；`scroll: false` 时只显示最新若干条。更多展示选项在 `/sidebar-cards` 的用户节点页。

## 限制

- 跳转依赖宿主的消息分页与导航命令，宿主升级后需复验。
- 超长会话首次打开会分页拉取历史；纯附件消息会落到上一条可定位消息。
