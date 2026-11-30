# mz-gpt-reset-credits

查询当前 ChatGPT/Codex 账户可用的重置卡，并在确认后兑换。查询的是订阅重置卡，不负责 Token、API 费用或额度统计。

## 命令

```text
/gpt-reset-credits
/gpt-reset-credits 兑换
/gpt-reset-credits 兑换第 2 张
```

不带“兑换”参数时只查询。兑换不可逆，必须通过原生权限确认；只有返回 `redeem_success` 才算成功，失败不会自动重试。

## 认证

需要 ChatGPT/Codex OAuth access token，而不是普通 API key。读取顺序：`CODEX_AUTH_PATH` → `~/.codex/auth.json` → `${XDG_DATA_HOME:-~/.local/share}/opencode/auth.json`。

凭证只传给同一次 Python helper，不写入项目文件，也不在输出中展示。不要分享认证文件。

## 环境

Linux/macOS 默认 `python3`，Windows 默认 `py -3`；可用 `OPENCODE_PYTHON` 指定解释器，不要在变量中附加参数。
