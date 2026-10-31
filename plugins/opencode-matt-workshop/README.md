# mz-opencode-matt-workshop

以 Matt Pocock Skills `v1.2.3` 的 25 个 Promoted Skills 为基础的工作流插件：三个 Primary 角色、四个 Worker、按需启动的重型流程，以及模型预设与网页编排台。

## 角色

| 角色 | 职责 |
| --- | --- |
| **Drafter** | 澄清决策、逐层提问、产出规划；不实施 |
| **Tinker**（默认） | 通用助手：解释、调研、设计、实现、调试；可委派 |
| **Foreman** | 主线自持，识别可并行的独立工作并整合结果 |

| Worker | 用途 |
| --- | --- |
| `maker` | 在 Assigned Scope 内完成一个有界实现单元 |
| `inspector` | 只读审查 Standards / Spec 一个维度 |
| `archivist` | 调研一手资料，写带引用的 Markdown 报告 |
| `surveyor` | 只读映射代码结构与关系 |

## 怎么选

- 想法不清楚：Drafter 澄清，然后自己切到 Tinker 或 Foreman。
- 清楚、直接做：Tinker。
- 有组织地并行推进：Foreman。
- 上下文太长、要跨窗口：明确要求 `to-spec` → `to-tickets`，新窗口再 `implement`。

验证按成本选择：已有的、针对当前修改的、时间有界的检查。TDD、独立完整 review、多方案设计、spec / tickets 等重型流程只在你明确要求时启动。高风险动作走原生确认；Git 提交、推送、改写历史只在你明确要求时执行。

## 模型预设

```text
/preset                 预设页：↑↓ 选择、Enter 应用、Esc 返回
/apply-preset <名字>     直接应用命名预设
/web-preset             打开本地网页编排台
```

网页编排台支持把模型拖到任意角色、链内排序、跨角色移动、拖回模型库删除；`variant` 从模型预设档位中选择；模型库可隐藏与找回。隐藏列表保存在 `~/.config/opencode/opencode-matt-workshop/ui.json`。

- “保存”只写预设文件。
- “保存并应用”写入并设为 active，随后重载 Agent；新派发的子代理使用新模型，已有会话保持原模型。
- 候选链按顺序保存，加载时取第一个仍在模型目录中的项。

预设文件默认 `~/.config/opencode/opencode-matt-workshop/presets.json`，可用插件选项 `presetsFile` 指定：

```jsonc
{
  "version": 1,
  "active": "cheap",
  "presets": {
    "base": {
      "agents": {
        "tinker": { "models": ["opencode-go/deepseek-v4.1-flash", "opencode-go/mimo-v2.5"], "variant": "high" }
      }
    },
    "cheap": {
      "extends": "base",
      "agents": {
        "maker": { "models": ["opencode-go/mimo-v2.5"] }
      }
    }
  }
}
```

角色键固定为 `drafter`、`tinker`、`foreman`、`maker`、`inspector`、`archivist`、`surveyor`；未知键、继承循环与非法 `provider/model` 会在写入前拒绝。

## 配置

```jsonc
{
  "plugins": [
    {
      "package": "./opencode-zh-bundle/plugins/opencode-matt-workshop",
      "options": {
        "agents": {
          "tinker": { "model": "opencode-go/deepseek-v4-flash", "variant": "high" },
          "maker": { "model": "opencode-go/mimo-v2.5" }
        }
      }
    }
  ]
}
```

可选覆盖只支持 `model`、`variant`、`temperature`、`steps`。未配置的角色继承当前模型。有 variant 档的模型才写 `variant`；无档位模型省略。

## Skills

- 25 个 Promoted Skills 注册为原生 Skill；普通技能按需发现，user-only 技能从模型可发现列表移除，但开放用户侧菜单。
- 重型技能不会自动启动；隐藏发现不等于禁止加载，已知 ID 仍可能被加载，实际权限由原生规则决定。
- 插件不设置 `hidden`，Agent 可见性跟随你的配置。

## Worker 边界

- 共享 working tree，只修改 assigned scope，不自行 commit / reset，不递归委派。
- 可跑普通 shell 取证；危险命令与 Git 变更默认 deny。
- Inspector / Surveyor 禁 `edit`；Archivist 只写指派的 Markdown；Maker 在范围内实施。
- 每个 Worker 有 `steps` 上限，持续无进展时停止并汇报阻塞点。默认：Maker 40、Inspector 24、Archivist 20、Surveyor 32。

## 生成与上游

上游快照固定为 `v1.2.3`（commit `6acc160e`）。`skills/`、`skill-manifest.json`、`dist/` 都是生成物，不要手改。同步与构建：

```bash
npm run sync:matt-skills
npm run build:matt-workshop
```

本地 `local-skills/`（当前是 `ask-matt`）只在源码仓库，不随运行包分发。插件变更后重启服务或 OpenCode。
