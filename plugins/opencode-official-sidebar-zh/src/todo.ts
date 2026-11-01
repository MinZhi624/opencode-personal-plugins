/**
 * 待办解析：改写自 OpenCode TUI（packages/tui/src/util/todo.ts，TUI v2.1.2）。
 *
 * MIT License
 * Copyright (c) 2025 opencode
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * 只保留 parseTodos / todoMarker / sessionTodos 三个小工具，并把上游依赖的
 * @opencode/client 类型换成本地结构化类型，避免导入 OpenCode 私有模块。
 */

export type TodoStatus = "pending" | "in_progress" | "completed" | "cancelled"

export type Todo = {
  content: string
  status: TodoStatus
}

/** 只读取这三项的消息形状：会话消息联合类型都满足本结构。 */
export interface TodoMessage {
  readonly id?: unknown
  readonly type?: unknown
  readonly content?: unknown
}

const statuses = new Set<unknown>(["pending", "in_progress", "completed", "cancelled"])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function parseTodos(value: unknown): Todo[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!isRecord(item) || typeof item.content !== "string" || !item.content) return []
    return [{ content: item.content, status: statuses.has(item.status) ? (item.status as TodoStatus) : "pending" }]
  })
}

export function todoMarker(status: TodoStatus, ascii = false): string {
  if (status === "completed") return ascii ? "[x]" : "[✓]"
  if (status === "in_progress") return ascii ? "[>]" : "[•]"
  if (status === "cancelled") return "[-]"
  return "[ ]"
}

/** 当前列表是 revert 边界之前最近一次已完成的 todowrite 调用输入。 */
export function sessionTodos(messages: ReadonlyArray<TodoMessage>, boundary?: string): Todo[] {
  const boundaryIndex = boundary ? messages.findIndex((message) => message.id === boundary) : -1
  const items = messages
    .slice(0, boundaryIndex === -1 ? messages.length : boundaryIndex)
    .flatMap((message) => (message.type === "assistant" && Array.isArray(message.content) ? message.content : []))
  // 上游用 findLast；这里反向下标遍历，兼容 ES2022 目标库。
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]
    if (!isRecord(item) || item.type !== "tool" || item.name !== "todowrite") continue
    const state = item.state
    if (!isRecord(state) || state.status !== "completed" || !isRecord(state.input)) continue
    return parseTodos(state.input.todos)
  }
  return []
}
