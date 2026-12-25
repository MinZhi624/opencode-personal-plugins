// OpenCode V2 适配入口：把上游 billion-context 的 V2 原生插件暴露给本 bundle。
//
// 为什么需要这个薄壳：上游 npm 包的 main 指向 CLI 入口（dist/index.js），
// OpenCode 2.x 以包名加载插件时会解析到它并失败（上游 #3976）；
// 上游自己的做法也是生成一个 re-export 目录再让 OpenCode 指向它。
// 这里转出其 exports["./server"]（即 dist/agent/opencode-native.js，
// 同时携带 V2 setup() 与 V1 server() 两个入口，本 bundle 只用 V2）。
//
// 压缩算法仍由上游实现；仅在 V2 工具转发前执行本包的授权策略。
import "./env-defaults.js"
import upstream from "billion-context/server"
import { guardedSetup } from "./compression-policy.js"

export default { id: upstream.id, setup: guardedSetup(upstream.setup) }
