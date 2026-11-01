/** @jsxImportSource @opentui/solid */
import "@opentui/solid/preload"
import { Plugin } from "@opencode/plugin/tui"
import type { Context } from "@opencode/plugin/tui/context"
import { registerSidebarCard, type CardRegistrationStatus } from "../../opencode-sidebar-host-zh/src/register-card.ts"
import { MCP_CARD_ID, McpCard } from "./mcp-card.tsx"
import { TODO_CARD_ID, TodoCard } from "./todo-card.tsx"

const PLUGIN_ID = "opencode-official-sidebar-zh"

/** 注册被宿主确定性拒绝时提示；排队与已接入不打扰用户。 */
function rejectedToast(context: Context, title: string, status: CardRegistrationStatus) {
  if (status.state !== "rejected") return
  context.ui.toast.show({
    title,
    message: `侧栏注册被拒：${status.code ?? "unknown"}${status.message ? `（${status.message}）` : ""}`,
    variant: "error",
  })
}

export default Plugin.define({
  id: PLUGIN_ID,
  setup(context) {
    // 两张卡共享同一 owner：cleanup 时逐条 dispose，只撤销本插件自己的注册。
    const mcp = registerSidebarCard({
      id: MCP_CARD_ID,
      owner: PLUGIN_ID,
      title: "MCP",
      render: ({ sessionID }) => <McpCard context={context} sessionID={sessionID} />,
      onStatus: (status) => rejectedToast(context, "MCP", status),
    })
    const todo = registerSidebarCard({
      id: TODO_CARD_ID,
      owner: PLUGIN_ID,
      title: "待办",
      render: ({ sessionID }) => <TodoCard context={context} sessionID={sessionID} />,
      onStatus: (status) => rejectedToast(context, "待办", status),
    })
    return () => {
      mcp.dispose()
      todo.dispose()
    }
  },
})
