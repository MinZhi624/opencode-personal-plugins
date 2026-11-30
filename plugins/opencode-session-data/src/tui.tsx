/** @jsxImportSource @opentui/solid */

import "@opentui/solid/preload"
import { Plugin } from "@opencode/plugin/tui"
import { installSessionDataSeam } from "./seam.ts"

/**
 * 共享会话数据模块（独立于侧栏宿主与任一业务卡片）。
 *
 * 拥有每个 TUI 实例一份的统计运行时（消息分页聚合、费用／Token 口径、TPS），
 * 通过版本化 globalThis seam 供卡片消费；自身不渲染任何侧栏内容。
 * 禁用本插件时，消费者通过 seam 缺席明确显示“数据不可用”。
 */
export default Plugin.define({
  id: "opencode-session-data",
  setup(context) {
    const installed = installSessionDataSeam(globalThis, context)
    return () => {
      installed.dispose()
    }
  },
})
