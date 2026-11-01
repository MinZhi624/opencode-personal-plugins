/** @jsxImportSource @opentui/solid */
import "@opentui/solid/preload"
import type { BoxRenderable } from "@opentui/core"
import type { Context } from "@opencode/plugin/tui/context"
import { createMemo, createSignal, For, Show } from "solid-js"
import { useSidebarDisplay } from "../../opencode-sidebar-host-zh/src/presentation.ts"

export const MCP_CARD_ID = "official.mcp"

type McpStatusName = "connected" | "pending" | "failed" | "disabled" | "needs_auth"

/** 官方侧栏的状态文案；顺序与 OpenCode 的 McpStatus 联合类型一致。 */
const MCP_STATUS_LABEL: Record<McpStatusName, string> = {
  connected: "已连接",
  pending: "连接中",
  failed: "失败",
  disabled: "已禁用",
  needs_auth: "需登录",
}

/** 「MCP」卡片：替换内置 `opencode.sidebar.mcp`，点击服务器行交给官方 mcp.list 命令。 */
export function McpCard(props: { context: Context; sessionID: string }) {
  // 开合状态按宿主 storage 持久化；键名带卡片前缀，避免与内置卡片的 "view" 冲突。
  const [view, updateView] = props.context.storage.store("mcp-view", { initial: { open: true } })
  const shown = useSidebarDisplay(MCP_CARD_ID)
  const [measured, setMeasured] = createSignal(0)
  const theme = () => props.context.theme
  const titleColor = () => shown().colors.title ?? theme().text.action.primary.base
  const bodyColor = () => shown().colors.body ?? theme().text.base
  const mutedColor = () => shown().colors.muted ?? theme().text.muted
  const dividerColor = () => shown().colors.divider ?? mutedColor()
  const indent = () => Math.max(0, shown().layout.indent ?? 0)
  const lineGap = () => Math.max(0, shown().layout.lineGap ?? 0)
  const withDivider = () => shown().layout.divider === true

  const session = createMemo(() => props.context.data.session.get(props.sessionID))
  const list = createMemo(() => props.context.data.location.mcp.server.list(session()?.location) ?? [])
  const active = createMemo(() => list().filter((item) => item.status.status === "connected").length)
  const errors = createMemo(
    () => list().filter((item) => item.status.status === "failed" || item.status.status === "needs_auth").length,
  )
  const open = () => view.open !== false
  const toggle = () => {
    void updateView((draft) => {
      draft.open = !draft.open
    }).catch(() => {
      props.context.ui.toast.show({ title: "MCP", message: "折叠状态保存失败", variant: "warning" })
    })
  }

  const dotColor = (status: McpStatusName) => {
    if (status === "connected") return theme().text.feedback.success.base
    if (status === "failed") return theme().text.feedback.error.base
    if (status === "needs_auth") return theme().text.feedback.warning.base
    return mutedColor()
  }
  const statusColor = (status: McpStatusName) =>
    status === "failed" ? theme().text.feedback.error.base : mutedColor()

  return (
    <Show when={list().length > 0}>
      <box
        flexDirection="column"
        onSizeChange={function (this: BoxRenderable) {
          if (this.width > 0 && this.width !== measured()) queueMicrotask(() => setMeasured(this.width))
        }}
      >
        <box flexDirection="row" gap={1} onMouseDown={toggle}>
          <text fg={titleColor()}>{open() ? "▼" : "▶"}</text>
          <text fg={titleColor()}><b>MCP</b></text>
          <Show when={!open()}>
            <text fg={mutedColor()}>{`(${active()} 活跃${errors() > 0 ? `, ${errors()} 错误` : ""})`}</text>
          </Show>
        </box>
        <Show when={withDivider()}>
          <text fg={dividerColor()} wrapMode="none" selectable={false}>{"─".repeat(Math.max(4, measured() || 20))}</text>
        </Show>
        <Show when={open()}>
          <box flexDirection="column" paddingLeft={indent()} gap={lineGap()}>
            <For each={list()}>
              {(item) => (
                <box
                  flexDirection="row"
                  gap={1}
                  minWidth={0}
                  onMouseUp={() => props.context.keymap.dispatch("mcp.list")}
                >
                  <text fg={dotColor(item.status.status)} flexShrink={0}>•</text>
                  <text fg={bodyColor()} wrapMode="none" truncate flexGrow={1} flexShrink={1} minWidth={0}>
                    <b>{item.name}</b>
                  </text>
                  <text fg={statusColor(item.status.status)} wrapMode="none" flexShrink={0}>
                    {MCP_STATUS_LABEL[item.status.status]}
                  </text>
                </box>
              )}
            </For>
          </box>
        </Show>
      </box>
    </Show>
  )
}
