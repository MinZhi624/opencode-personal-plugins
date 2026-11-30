# mz-opencode-enhanced-sidebar-zh（旧聚合入口）

第一代聚合侧栏，仅作回退保留。**不要与 `mz-opencode-sidebar-host-zh` 及新卡片同时加载。**

新安装请使用宿主加独立卡片：

```json
"./opencode-zh-bundle/plugins/opencode-sidebar-host-zh"
```

迁移时从 `cli.json` 删除本插件条目，再启用宿主与需要的卡片；旧排序设置可通过 `/sidebar-host-import` 迁移。旧聚合入口仍提供上下文、TPS、花费与子代理监控，但不再新增功能。
