# mz-opencode-quota-zh

基于 [`@slkiser/opencode-quota`](https://github.com/slkiser/opencode-quota) v6 的中文 Fork：额度查询、历史 Token 统计与 API 标价估算。Provider、认证、多账号、缓存、命令与报表沿用上游，本地负责中文展示与侧栏接入。

## 命令

```text
/quota    # 统一窗口：额度、用量、诊断、设置
```

价格刷新在用量页，维护公告在插件页。侧栏额度卡片由 `mz-opencode-quota-card-zh` 注册到宿主，本插件提供后台服务与 RPC。

## 展示

- 侧栏保留卡片式额度布局：Provider／账号分组、剩余额度条、已用／剩余百分比、中文重置倒计时。
- 进度条样式、参考线、倒计时格式、额度行顺序等设置在各展示位置联动；侧栏卡片之间的排序与显隐由宿主负责。
- 价格由服务端统一选择与刷新，TUI 经 RPC 镜像同一份快照；快照更新后历史金额按新价格重新计算。
- 没有价格的模型保留 Token 并标记“未定价”，不显示为 `$0`。

## 配置与数据

- 配置：`~/.config/opencode/opencode-quota/settings.jsonc`（遵循 `XDG_CONFIG_HOME`）。
- 会话数据库只读，不写回；价格缓存只保留模型 ID 与价格字段。
- 凭据只在服务端使用，不进入 TUI、公开 RPC 或诊断输出。
- 查询失败不会显示为 0% 或免费；保留旧数据时会标注刷新失败与上次成功时间。

## 上游与许可证

上游固定为 v6（`v6.0.0-beta.1`），溯源见 [UPSTREAM-PROVENANCE.md](UPSTREAM-PROVENANCE.md)。原始逻辑来自 `@slkiser/opencode-quota`，MIT 许可证。
