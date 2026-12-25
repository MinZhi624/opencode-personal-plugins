import { cp, mkdir, readdir, rm } from "node:fs/promises"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { compileTuiPlugins } from "./lib/compile-tui.mjs"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const destination = join(root, "runtime-stage")
const copy = async (from, to = from, options = {}) => {
  const target = join(destination, to)
  await mkdir(dirname(target), { recursive: true })
  return cp(join(root, from), target, { recursive: true, force: true, ...options })
}

await rm(destination, { recursive: true, force: true })
await mkdir(destination, { recursive: true })
await Promise.all([
  copy("config"),
  copy("plugins/opencode-quota-zh/dist", "plugins/opencode-quota-zh/dist"),
  copy("plugins/opencode-quota-zh/package.json", "plugins/opencode-quota-zh/package.json"),
  copy("plugins/opencode-quota-zh/index.ts", "plugins/opencode-quota-zh/index.ts"),
  copy("plugins/opencode-quota-zh/tui.ts", "plugins/opencode-quota-zh/tui.ts"),
  copy("plugins/opencode-quota-zh/LICENSE", "plugins/opencode-quota-zh/LICENSE"),
  copy("plugins/opencode-quota-zh/README.zh.md", "plugins/opencode-quota-zh/README.zh.md"),
  copy("plugins/opencode-enhanced-sidebar-zh"),
  copy("plugins/opencode-session-data"),
  copy("plugins/opencode-sidebar-host-zh"),
  copy("plugins/opencode-session-overview-zh"),
  copy("plugins/opencode-user-timeline-zh"),
  copy("plugins/opencode-official-sidebar-zh"),
  copy("plugins/opencode-subagent-card-zh"),
  copy("plugins/opencode-quota-card-zh"),
  copy("plugins/opencode-skill-panel"),
  copy("plugins/gpt-reset-credits"),
  copy("plugins/opencode-billion-context"),
  copy("plugins/opencode-ssh-workshop/dist"),
  copy("plugins/opencode-ssh-workshop/package.json", "plugins/opencode-ssh-workshop/package.json"),
  copy("plugins/opencode-ssh-workshop/index.ts", "plugins/opencode-ssh-workshop/index.ts"),
  copy("plugins/opencode-ssh-workshop/tui.ts", "plugins/opencode-ssh-workshop/tui.ts"),
  copy("plugins/opencode-ssh-workshop/LICENSE", "plugins/opencode-ssh-workshop/LICENSE"),
  copy("plugins/opencode-ssh-workshop/README.md", "plugins/opencode-ssh-workshop/README.md"),
  copy("package.json"), copy("package-lock.json"), copy(".npmrc"), copy("README.md"), copy("LICENSE"), copy("THIRD_PARTY_NOTICES.md"), copy("install.sh"), copy("install.ps1"),
  copy("scripts/install-main.mjs", "scripts/install-main.mjs"),
  copy("scripts/install-groups.mjs", "scripts/install-groups.mjs"),
])
await copy("plugins/opencode-matt-workshop/dist", "plugins/opencode-matt-workshop/dist")
await copy("plugins/opencode-matt-workshop/skills", "plugins/opencode-matt-workshop/skills")
await copy("plugins/opencode-matt-workshop/licenses", "plugins/opencode-matt-workshop/licenses")
await copy("plugins/opencode-matt-workshop/package.json", "plugins/opencode-matt-workshop/package.json")
await copy("plugins/opencode-matt-workshop/index.ts", "plugins/opencode-matt-workshop/index.ts")
await copy("plugins/opencode-matt-workshop/tui.tsx", "plugins/opencode-matt-workshop/tui.tsx")
await copy("plugins/opencode-matt-workshop/tui", "plugins/opencode-matt-workshop/tui")
await copy("plugins/opencode-matt-workshop/shared", "plugins/opencode-matt-workshop/shared")
await copy("plugins/opencode-matt-workshop/web", "plugins/opencode-matt-workshop/web")
await copy("plugins/opencode-matt-workshop/README.md", "plugins/opencode-matt-workshop/README.md")
await copy("plugins/opencode-matt-workshop/skill-manifest.json", "plugins/opencode-matt-workshop/skill-manifest.json")

// Only transform the staged copy: production TUI entrypoints load plain JS, while
// old TS/TSX paths retain their original contents. No source or server entry is changed.
await compileTuiPlugins(join(destination, "plugins"))

async function list(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  return (await Promise.all(entries.map(async (entry) => entry.isDirectory() ? list(join(directory, entry.name)) : [join(directory, entry.name)]))).flat()
}
const staged = (await list(destination)).map((path) => relative(destination, path).replaceAll("\\", "/"))
// matt-workshop 的源码资产只允许出现在源码仓库：vendor / src / 内部 docs / 本地技能源目录
// 一律不得进入运行包。local-skills 是手写本地技能（当前为 ask-matt）的唯一来源，
// 日常同步会优先读取它覆盖同名上游技能后生成 skills/，但 local-skills 本身不参与发行。
const forbidden = staged.filter((path) => /plugins\/opencode-matt-workshop\/(vendor|src|docs\/adr|docs\/implementation|local-skills)(\/|$)|plugins\/opencode-ssh-workshop\/(vendor|src)(\/|$)|(^|\/)\.agents(\/|$)|(^|\/)CONTEXT\.md$|sync-matt-skills|skill-policy|upstream-provenance/.test(path))
const quotaZhAllowed = /^plugins\/opencode-quota-zh\/(dist\/|index\.ts$|tui\.(?:ts|js)$|package\.json$|LICENSE$|README\.zh\.md$)/
for (const path of staged) {
  if (path.startsWith("plugins/opencode-quota-zh/") && !quotaZhAllowed.test(path)) {
    forbidden.push(`non-runtime quota-zh file staged: ${path}`)
  }
}
const scriptsAllowed = new Set(["scripts/install-main.mjs", "scripts/install-groups.mjs"])
for (const path of staged) {
  if (path.startsWith("scripts/") && !scriptsAllowed.has(path)) {
    forbidden.push(`non-runtime script staged: ${path}`)
  }
}
// 生产关键文件断言：Server：index.ts → dist/index.js；预编译 TUI：tui.js → dist/tui-v2.js。
// 原 TS/TSX 路径保留原文件，兼容已打开的客户端。
// 直接 import 的模块，以及运行包自身需要的环境声明。缺任何一条都意味着某个 copy 规则被删改，
// 运行时会以“模块缺失”在加载期失败，所以在这里就炸掉，而不是让 stage 假通过。
// 只断言入口直连的关键文件：v6 树的其余文件由 dist/ 整目录复制带入。
// 侧栏宿主控制窗口直接 import 的生产模块（control-window + ui/ 组件）同理纳入：
// 缺任何一个都会让控制窗口在加载期报“模块缺失”；新额度卡片 adapter 与 skill-options 同理。
const required = ["config/opencode.jsonc", "config/cli.json", "scripts/install-main.mjs", "scripts/install-groups.mjs", ".npmrc", "plugins/opencode-matt-workshop/index.ts", "plugins/opencode-matt-workshop/dist/src/index.js", "plugins/opencode-matt-workshop/tui.tsx", "plugins/opencode-matt-workshop/tui/entry.tsx", "plugins/opencode-matt-workshop/tui/preset-card.tsx", "plugins/opencode-matt-workshop/tui/preset-page.tsx", "plugins/opencode-matt-workshop/tui/rpc-client.ts", "plugins/opencode-matt-workshop/tui/web-server.ts", "plugins/opencode-matt-workshop/shared/rpc.ts", "plugins/opencode-matt-workshop/shared/presets.ts", "plugins/opencode-matt-workshop/web/index.html", "plugins/opencode-matt-workshop/web/app.js", "plugins/opencode-matt-workshop/web/styles.css", "plugins/opencode-matt-workshop/skill-manifest.json", "plugins/opencode-matt-workshop/skills/ask-matt/SKILL.md", "plugins/opencode-matt-workshop/skills/wizard/template.sh", "plugins/opencode-matt-workshop/licenses/MATT-POCOCK-SKILLS-LICENSE", "plugins/opencode-quota-zh/index.ts", "plugins/opencode-quota-zh/tui.ts", "plugins/opencode-quota-zh/package.json", "plugins/opencode-quota-zh/dist/index.js", "plugins/opencode-quota-zh/dist/tui-v2.tsx", "plugins/opencode-quota-zh/dist/quota-rpc.js", "plugins/opencode-quota-zh/dist/lib/quota-sidebar-cards.js", "plugins/opencode-quota-zh/dist/local-tui-bridge.js", "plugins/opencode-quota-zh/dist/v6/plugin.js", "plugins/opencode-quota-zh/dist/v6/rpc.js", "plugins/opencode-quota-zh/dist/v6/lib/modelsdev-pricing.js", "plugins/opencode-quota-zh/dist/v6/data/modelsdev-pricing.min.json", "plugins/opencode-quota-zh/dist/v6/core/usage.js", "plugins/opencode-quota-zh/dist/v6/tui/index.js", "plugins/opencode-quota-zh/dist/v6/tui/index.tsx", "plugins/opencode-session-data/src/metrics/quota-usage-rpc.ts", "plugins/opencode-session-data/tui.ts", "plugins/opencode-sidebar-host-zh/tui.ts", "plugins/opencode-sidebar-host-zh/src/presentation.ts", "plugins/opencode-sidebar-host-zh/src/card-controls.ts", "plugins/opencode-sidebar-host-zh/src/plugin-options.ts", "plugins/opencode-sidebar-host-zh/src/control-window.tsx", "plugins/opencode-sidebar-host-zh/src/ui/types.ts", "plugins/opencode-sidebar-host-zh/src/ui/text.ts", "plugins/opencode-sidebar-host-zh/src/ui/appearance.ts", "plugins/opencode-sidebar-host-zh/src/ui/rail.tsx", "plugins/opencode-sidebar-host-zh/src/ui/option-row.tsx", "plugins/opencode-session-overview-zh/tui.ts", "plugins/opencode-subagent-card-zh/tui.ts", "plugins/opencode-quota-card-zh/tui.ts", "plugins/opencode-quota-card-zh/src/native-quota-card.tsx", "plugins/opencode-skill-panel/tui.ts", "plugins/opencode-skill-panel/src/tui-v2.tsx", "plugins/opencode-skill-panel/src/skill-tracker.ts", "plugins/opencode-skill-panel/src/skill-options.ts"]
required.push(
  "plugins/opencode-billion-context/package.json",
  "plugins/opencode-billion-context/index.js",
  "plugins/opencode-billion-context/env-defaults.js",
  "plugins/opencode-billion-context/compression-policy.js",
  "plugins/opencode-billion-context/README.md",
  "plugins/opencode-user-timeline-zh/package.json",
  "plugins/opencode-user-timeline-zh/LICENSE",
  "plugins/opencode-user-timeline-zh/tui.ts",
  "plugins/opencode-user-timeline-zh/src/tui.tsx",
  "plugins/opencode-user-timeline-zh/src/card-controls.ts",
  "plugins/opencode-user-timeline-zh/src/timeline-options.ts",
  "plugins/opencode-user-timeline-zh/src/timeline-model.ts",
  "plugins/opencode-user-timeline-zh/src/timeline-panel.tsx",
  "plugins/opencode-session-overview-zh/src/card-controls.ts",
  "plugins/opencode-subagent-card-zh/src/card-controls.ts",
  "plugins/opencode-skill-panel/src/card-controls.ts",
  "plugins/opencode-official-sidebar-zh/package.json",
  "plugins/opencode-official-sidebar-zh/tui.ts",
  "plugins/opencode-official-sidebar-zh/src/tui.tsx",
  "plugins/opencode-official-sidebar-zh/src/mcp-card.tsx",
  "plugins/opencode-official-sidebar-zh/src/todo-card.tsx",
  "plugins/opencode-official-sidebar-zh/src/todo.ts",
  "plugins/opencode-ssh-workshop/dist/src/index.js",
  "plugins/opencode-ssh-workshop/dist/src/tui.js",
  "plugins/opencode-ssh-workshop/dist/grammar/tree-sitter-bash.wasm",
  "plugins/opencode-ssh-workshop/dist/grammar/README.md",
  "plugins/opencode-ssh-workshop/dist/grammar/LICENSE",
  "plugins/opencode-ssh-workshop/LICENSE",
  "plugins/opencode-ssh-workshop/README.md",
)
for (const path of required) if (!staged.includes(path)) forbidden.push(`missing required runtime file: ${path}`)
if (forbidden.length) throw new Error(`Runtime distribution isolation failed:\n${forbidden.join("\n")}`)
// 安装器会先暂存、再在目标 bundle 安装依赖；因此这里不能默认加载需要
// web-tree-sitter 的解析器。直接运行本脚本时仍做真实解析，安装器必须显式
// 传入 --defer-runtime-check，并在 npm ci 后从目标布局补做同一检查。
// 解析器在首次加载时校验固定 grammar SHA-256，因此上面的真实解析和安装后的
// verifySshRuntime() 都会覆盖哈希，而不只是检查文件存在。
if (!process.argv.includes("--defer-runtime-check")) {
  const { pathToFileURL } = await import("node:url")
  const { scanBashCommand } = await import(pathToFileURL(join(destination, "plugins/opencode-ssh-workshop/dist/src/shell-parser.js")).href)
  const sshScan = await scanBashCommand("env git 'push' origin main")
  if (!sshScan.resources.includes("git push origin main")) throw new Error("Staged SSH Bash parser check failed")
} else {
  console.log("SSH parser runtime check deferred until bundle dependencies are installed")
}
console.log(`Runtime staging passed (${staged.length} files): ${destination}`)
