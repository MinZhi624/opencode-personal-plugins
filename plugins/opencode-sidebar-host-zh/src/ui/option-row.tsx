/**
 * 设置行：标题 ‹ 值 ›（或 ▸ 动作、[x] 开关）、行下注释／详情。
 *
 * 选中态沿用 Quota 窗口：action.primary 的底色与文字色，列表行不加粗；
 * 分组标题才加粗。布尔行在标题前显示 [x]／[ ]，不再占一列写“开/关”。
 */
/** @jsxImportSource @opentui/solid */
import { TextAttributes } from "@opentui/core"
import type { JSX } from "@opentui/solid"
import { Show } from "solid-js"
import { columnsOf, fit, lineColumns, noteIndent, padEndDisplay, STACK_WIDTH } from "./text.ts"
import type { WindowTheme } from "./types.ts"

export interface OptionLine {
  id: string
  title: string
  value: () => string
  /** ←/→ 回调；没有则不是可切换行。 */
  cycle?: (delta: number) => void
  /** space／enter 或点击值列的回调。 */
  run?: () => void
  note?: () => string
  detail?: () => string
  /** 动作行：整行按按钮显示。 */
  action?: boolean
  /** 动作按钮的统一宽度（含左右空格）；同一组动作按最长标题算一次。 */
  actionWidth?: number
  /** 标题上方的分组标题（只在该组第一行给出）。 */
  group?: string
  /** 纯信息行：不参与选择、不高亮。 */
  info?: boolean
  /** 信息行用警告色。 */
  warning?: boolean
  /** 值列的语义色。 */
  tone?: "warning" | "muted"
  /** 值列宽度（默认自适应）。 */
  valueWidth?: number
  /** 布尔行：标题前显示 [x]／[ ]；有 cycle 时同时保留左右箭头。 */
  tick?: boolean
}

export function OptionRow(props: {
  line: OptionLine
  theme: WindowTheme
  active: boolean
  /** 行可用宽度（不含导航）；undefined = 不收缩。 */
  width?: number
  /** 行上按下：选中本行。 */
  press: () => void
  /** 使用本行（space／enter／点击值列）。 */
  use: () => void
}): JSX.Element {
  const line = props.line
  const accent = () => props.theme.text.action.primary.selected ?? props.theme.text.action.primary.base
  const activeFg = () => props.theme.text.action.primary.focused ?? props.theme.text.action.primary.base
  const fg = () => (props.active ? activeFg() : props.theme.text.base)
  const rowBg = () =>
    props.active ? (props.theme.background?.action?.primary?.focused ?? props.theme.background?.raised.high) : undefined
  const valueColor = () => {
    if (props.active) return activeFg()
    if (line.tone === "warning") return props.theme.text.feedback.warning.base
    if (line.tone === "muted") return props.theme.text.muted
    return props.theme.text.base
  }
  const columns = () => lineColumns(props.width, line.valueWidth)
  const note = () => line.note?.() ?? ""
  const noteInline = () => {
    if (props.width === undefined) return true
    const end = 3 + columns().title + 1 + 2 + columns().value + 2
    return end + 2 + columnsOf(note()) <= props.width
  }
  /** 极窄窗：上下堆叠。 */
  const stack = () => props.width !== undefined && props.width < STACK_WIDTH
  /** 行下缩进：横向排时跟在值后，堆叠时只缩进一点；都按可用宽钳制。 */
  const indent = () => noteIndent(props.width, stack() ? 2 : 3 + columns().title + 3)

  const groupHeading = () => (
    <Show when={line.group}>
      <box paddingTop={1}>
        <text fg={accent()} attributes={TextAttributes.BOLD} wrapMode="none" selectable={false}>
          {` ${line.group}`}
        </text>
      </box>
    </Show>
  )

  const noteBelow = (left = indent()) => (
    <Show when={note()}>
      <box paddingLeft={left} width={props.width}>
        <text fg={line.warning ? props.theme.text.feedback.warning.base : props.theme.text.muted} wrapMode="word" selectable={false}>
          {note()}
        </text>
      </box>
    </Show>
  )

  if (line.info) {
    return (
      <box paddingLeft={stack() ? 1 : 3} flexShrink={1}>
        <text
          fg={line.warning ? props.theme.text.feedback.warning.base : props.theme.text.muted}
          wrapMode="word"
          selectable={false}
        >
          {line.title}
        </text>
      </box>
    )
  }

  if (line.action) {
    const width = line.actionWidth ?? columnsOf(line.title) + 4
    const label = ` ${padEndDisplay(fit(line.title, Math.max(2, width - 2)), Math.max(2, width - 2))} `
    return (
      <>
        {groupHeading()}
        <box
          flexDirection="row"
          paddingLeft={stack() ? 1 : 3}
          paddingBottom={1}
          flexShrink={1}
        >
          <box
            id={`sidebar-cards.${line.id}`}
            flexShrink={0}
            onMouseDown={props.press}
          >
            <text
              fg={props.active ? activeFg() : props.theme.text.base}
              bg={props.active ? rowBg() : props.theme.background?.raised.high}
              wrapMode="none"
              selectable={false}
              onMouseUp={props.use}
            >
              {label}
            </text>
          </box>
          <Show when={note()}>
            <text fg={props.theme.text.muted} wrapMode="word" flexShrink={1} selectable={false}>
              {`  ${note()}`}
            </text>
          </Show>
        </box>
      </>
    )
  }

  if (line.tick !== undefined) {
    return (
      <>
        {groupHeading()}
        <box
          id={`sidebar-cards.${line.id}`}
          flexDirection="row"
          backgroundColor={rowBg()}
          onMouseDown={props.press}
        >
          <text fg={fg()} wrapMode="none" flexShrink={0} selectable={false} onMouseUp={props.use}>
            {"   "}
            <span style={{ fg: line.tick ? accent() : props.theme.text.muted }}>{line.tick ? "[x] " : "[ ] "}</span>
            {padEndDisplay(fit(line.title, Math.max(4, columns().title - 4)), Math.max(4, columns().title - 4))}
          </text>
          <Show when={line.cycle}>
            <text fg={props.active ? fg() : accent()} wrapMode="none" flexShrink={0} selectable={false} onMouseUp={() => line.cycle?.(-1)}>
              {"  ‹ "}
            </text>
          </Show>
          <Show when={line.cycle || line.value()}>
            <text fg={valueColor()} wrapMode="none" flexShrink={0} selectable={false} onMouseUp={props.use}>
              {` ${line.value()}`}
            </text>
          </Show>
          <Show when={line.cycle}>
            <text fg={props.active ? fg() : accent()} wrapMode="none" flexShrink={0} selectable={false} onMouseUp={() => line.cycle?.(1)}>
              {" ›"}
            </text>
          </Show>
        </box>
        {noteBelow(3)}
      </>
    )
  }

  const arrow = (text: string, onUp: () => void) => (
    <text
      fg={props.active ? fg() : accent()}
      wrapMode="none"
      flexShrink={0}
      selectable={false}
      onMouseUp={onUp}
    >
      {text}
    </text>
  )

  return (
    <>
      {groupHeading()}
      <box
        id={`sidebar-cards.${line.id}`}
        flexDirection="row"
        backgroundColor={rowBg()}
        onMouseDown={props.press}
      >
        <Show
          when={!stack()}
          fallback={
            <box flexDirection="column" flexShrink={1}>
              <text fg={fg()} wrapMode="none" flexShrink={0} selectable={false}>
                {`   ${fit(line.title, Math.max(4, (props.width ?? 16) - 3))}`}
              </text>
              <box flexDirection="row">
                <Show when={line.cycle} fallback={<text fg={props.theme.text.muted} wrapMode="none" flexShrink={0} selectable={false}>{"  "}</text>}>
                  {arrow("‹ ", () => line.cycle?.(-1))}
                </Show>
                <text fg={valueColor()} wrapMode="none" flexShrink={0} selectable={false} onMouseUp={props.use}>
                  {fit(line.value(), Math.max(4, (props.width ?? 12) - 8))}
                </text>
                {arrow(line.run ? " ▸" : line.cycle ? " ›" : "  ", props.use)}
              </box>
            </box>
          }
        >
          <text fg={fg()} wrapMode="none" flexShrink={0} selectable={false}>
            {`   ${padEndDisplay(fit(line.title, columns().title), columns().title)} `}
          </text>
          <Show when={line.cycle} fallback={<text fg={props.theme.text.muted} wrapMode="none" flexShrink={0} selectable={false}>{"  "}</text>}>
            {arrow("‹ ", () => line.cycle?.(-1))}
          </Show>
          <text fg={valueColor()} wrapMode="none" flexShrink={0} selectable={false} onMouseUp={props.use}>
            {padEndDisplay(fit(line.value(), columns().value), columns().value)}
          </text>
          {arrow(line.run ? " ▸" : line.cycle ? " ›" : "  ", props.use)}
          <Show when={note() && noteInline()}>
            <box paddingLeft={2} flexShrink={1}>
              <text fg={props.theme.text.muted} wrapMode="word" selectable={false}>
                {note()}
              </text>
            </box>
          </Show>
        </Show>
      </box>
      <Show when={note() && !noteInline()}>
        <box paddingLeft={indent()} width={props.width}>
          <text fg={props.theme.text.muted} wrapMode="word" selectable={false}>
            {note()}
          </text>
        </box>
      </Show>
      <Show when={line.detail?.()}>
        <box paddingLeft={indent()} width={props.width}>
          <text fg={props.theme.text.muted} wrapMode="word" selectable={false}>
            {line.detail?.() ?? ""}
          </text>
        </box>
      </Show>
    </>
  )
}
