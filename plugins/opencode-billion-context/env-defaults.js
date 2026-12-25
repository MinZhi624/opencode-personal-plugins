import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

// 独立配置只供新版适配器启动的代理使用，避免旧进程热加载后丢失 requireNudge。
const profile = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "opencode", "billion-context-guarded.json")
if (!process.env.BILI_CONFIG_FILE && existsSync(profile)) process.env.BILI_CONFIG_FILE = profile

// 本 bundle 通过 package-lock.json + `npm ci --omit=dev` 固定上游 billion-context
// 版本（见根 package.json）。上游默认开启两条会绕开锁文件的自动改动通道：
//   1. autoUpdate：每 ~3 分钟检查 npm 新版本（ACP_AUTO_UPDATE）；
//   2. advisoryCheck：命中严重缺陷区间时强制安装指定版本（BILI_ADVISORY_CHECK）。
// 两者都会让运行期版本与 bundle 记录漂移，故这里默认关闭、彻底锁版本；
// 安全/缺陷通告仍经 releaseNotesCheck 在 /acp 面板提示（只提示、不安装），
// 版本修复随本包依赖升级进行。
// 仅在调用方未显式设置时生效：环境里显式设置这两个变量的用户优先。
// 注意本文件必须在 index.js 里先于上游模块求值（ESM 依赖按 import 顺序求值），
// 上游部分配置在模块求值期读取环境变量。
process.env.ACP_AUTO_UPDATE ??= "0"
process.env.BILI_ADVISORY_CHECK ??= "0"
