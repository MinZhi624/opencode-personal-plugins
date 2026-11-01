/** @jsxImportSource @opentui/solid */
import "@opentui/solid/preload"
import type { BoxRenderable } from "@opentui/core"
import { TextAttributes } from "@opentui/core"
import type { Context } from "@opencode/plugin/tui/context"
import { createMemo, createSignal, For, Show } from "solid-js"
import { useSidebarDisplay } from "../../opencode-sidebar-host-zh/src/presentation.ts"
import { sessionTodos, todoMarker, type TodoStatus } from "./todo.ts"

export const TODO_CARD_ID = "official.todo"

/** 「待办」卡片：替换内置 `opencode.sidebar.todo`，读取最近一次 todowrite 的列表。 */
export function TodoCard(props: { context: Context; sessionID: string }) {
  // 与 MCP 卡一致：开合状态独立持久化，不与内置卡片的 "view" 共用。
  const [view, updateView] = props.context.storage.store("todo-view", { initial: { open: true } })
  const shown = useSidebarDisplay(TODO_CARD_ID)
  const [measured, setMeasured] = createSignal(0)
  const theme = () => props.context.theme
  const titleColor = () => shown().colors.title ?? theme().text.action.primary.base
  const mutedColor = () => shown().colors.muted ?? theme().text.muted
  const dividerColor = () => shown().colors.divider ?? mutedColor()
  const indent = () => Math.max(0, shown().layout.indent ?? 0)
  const lineGap = () => Math.max(0, shown().layout.lineGap ?? 0)
  const withDivider = () => shown().layout.divider === true

  const list = createMemo(() =>
    sessionTodos(
      props.context.data.session.message.list(props.sessionID),
      props.context.data.session.get(props.sessionID)?.revert?.messageID,
    ),
  )
  const remaining = createMemo(
    () => list().filter((item) => item.status === "pending" || item.status === "in_progress").length,
  )
  const open = () => view.open !== false
  const toggle = () => {
    void updateView((draft) => {
      draft.open = !draft.open
    }).catch(() => {
      props.context.ui.toast.show({ title: "待办", message: "折叠状态保存失败", variant: "warning" })
    })
  }

  const todoColor = (status: TodoStatus) => {
    if (status === "in_progress") return theme().text.feedback.warning.base
    if (status === "cancelled") return theme().text.faint
    return mutedColor()
  }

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
          <text fg={titleColor()}><b>待办</b></text>
          <Show when={!open() && list().length > 2}>
            <text fg={mutedColor()}>{`（剩余 ${remaining()}）`}</text>
          </Show>
        </box>
        <Show when={withDivider()}>
          <text fg={dividerColor()} wrapMode="none" selectable={false}>{"─".repeat(Math.max(4, measured() || 20))}</text>
        </Show>
        <Show when={open()}>
          <box flexDirection="column" paddingLeft={indent()} gap={lineGap()}>
            <For each={list()}>
              {(item) => (
                <box flexDirection="row" gap={0}>
                  <text flexShrink={0} fg={todoColor(item.status)}>{`${todoMarker(item.status)} `}</text>
                  <text
                    flexGrow={1}
                    wrapMode="word"
                    fg={todoColor(item.status)}
                    attributes={item.status === "cancelled" ? TextAttributes.STRIKETHROUGH : undefined}
                  >
                    {item.content}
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
