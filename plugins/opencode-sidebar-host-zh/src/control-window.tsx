/**
 * /sidebar_setting 统一窗口：卡片排列显隐、布局、颜色、快捷入口，以及各卡片经
 * card-controls 提供的自有设置。
 *
 * 定位与边界：
 * - 形态是 `session.composer.top` 里的一个窗口（Quota 窗口同款槽位），键盘经 SDK 的
 *   keymap.layer + target 管理，只在本窗口持有键盘时响应，不抢占消息框的按键；
 * - 一切编辑都是内存草稿：排列／显隐经宿主 preview 立即反映到侧栏（不落盘），
 *   外观（布局＋颜色共用一份 SidebarAppearance 草稿）经宿主 effect 发布给侧栏卡片，
 *   卡片设置经 setCardControlPreview 预览；快捷入口不做实时预览，保存后生效；
 * - 一切保存都走宿主既有 cli.json 写通道：config.update 回调里用
 *   sameSidebarCards(current, baseline) 比对**原始基线**，文件被其他窗口或
 *   /sidebar-host-* 命令改过就拒绝写入，绝不覆盖外部修改；
 * - 卡片自己的设置由 owner 保存（save(values, baseline)），随后 read() 读回确认；
 * - 整体保存：各页草稿独立保留，切页不打断；关闭或打开其他编辑器时统一询问
 *   「保存全部／放弃全部／继续」，保存失败保留草稿。
 * - 官方块来源属于安装级选择，不在本窗口内切换；这里只保留日常展示偏好。
 */
/** @jsxImportSource @opentui/solid */
import "@opentui/solid/preload"
import type { Context } from "@opencode/plugin/tui/context"
import { InputRenderable, TextareaRenderable } from "@opentui/core"
import type { BoxRenderable, Renderable, ScrollBoxRenderable } from "@opentui/core"
import type { JSX } from "@opentui/solid"
import { createEffect, createMemo, createSignal, onCleanup, onMount, Show } from "solid-js"
import {
  changeSidebarCard,
  completeSidebarCards,
  resolveSidebarBar,
  sameSidebarCards,
  sameSidebarShortcuts,
  shortcutsOf,
  SIDEBAR_SHORTCUT_CATEGORY_KEYS,
  type SidebarCardSettings,
  type SidebarLayoutNumberField,
} from "./host-settings.ts"
import { sameCardControlValues, setCardControlPreview, useCardControls } from "./card-controls.ts"
import type { CardControlField, CardControls, CardControlValue, CardControlValues } from "./card-controls.ts"
import {
  isSidebarColor,
  SIDEBAR_COLOR_ROLES,
  type SidebarAppearance,
  type SidebarColorRole,
  type SidebarLayout,
  type SidebarShortcutCategory,
  type SidebarShortcuts,
} from "./presentation.ts"
import {
  appearanceOf,
  sameAppearance,
  INHERIT_TITLE,
  ownCardBar,
  ownCardValue,
  SHAPE_CHOICES,
  shapeTitle,
  stepChoice,
  UNSET_TITLE,
  withCardBar,
  withCardValue,
} from "./ui/appearance.ts"
import {
  BAR_WIDTH_CHOICES,
  BAR_WIDTH_VALUES,
  COLOR_ROLE_TITLES,
  colorTitle,
  dividerTitle,
  FOLLOW_THEME_TITLE,
  layoutChoices,
  layoutFieldTitle,
  LAYOUT_NUMBER_FIELDS,
  patchColorRole,
  patchLayoutField,
  widthTitle,
} from "./ui/appearance-fields.ts"
import {
  SHORTCUT_CATEGORY_DESCRIPTIONS,
  SHORTCUT_CATEGORY_TITLES,
  SHORTCUT_CHANNEL_KEYS,
  SHORTCUT_CHANNEL_TITLES,
  type ShortcutCategoryKey,
  type ShortcutChannelKey,
} from "./ui/shortcut-fields.ts"
import { OptionRow, type OptionLine } from "./ui/option-row.tsx"
import { PageStrip, Rail, railRoomOfWidth } from "./ui/rail.tsx"
import { columnsOf } from "./ui/text.ts"
import type { ControlWindowHost, SaveResult, WindowTheme } from "./ui/types.ts"

/** keymap 分组名（键盘帮助里显示）。 */
const KEYS = "侧栏设置"
/** 窗口标题。 */
const TITLE = "侧栏设置"
/** 窗口默认高度（量到会话列之前先用它兜底，避免无限撑高）。 */
const DEFAULT_ROOM = 16
/** 高度下限：短终端也不把消息框挤没。上限不封顶——与 Quota 窗口一致，随屏幕伸展。 */
const ROOM_MIN = 10
/** 窄于这个宽度时左导航收成横排页面条。 */
const NARROW_WIDTH = 52
/** 渲染able id 前缀，供 scrollbox 滚动选中行。 */
const ROW_ID = "sidebar-cards."

export interface ControlWindow {
  /** 打开（或把已开的窗口拉回页面列表）。 */
  open(): void
  readonly Slot: () => JSX.Element
  /** 插件卸载时调用：清预览，不断言任何持久化状态。 */
  dispose(): void
}

type Zone = "rail" | "body"
/** 页面种类：卡片（排列显隐）、布局、颜色、快捷入口，以及各 provider 的卡片设置页。 */
type PageKind = "arrangement" | "layout" | "colors" | "shortcuts" | "control"
/** 顶栏分组：与 Quota 窗口一样，先分组，再在左侧选页。 */
type PageGroup = "sidebar" | "appearance" | "entry"
const PAGE_GROUPS: readonly { readonly id: PageGroup; readonly title: string }[] = [
  { id: "sidebar", title: "侧栏" },
  { id: "appearance", title: "外观" },
  { id: "entry", title: "入口" },
]

interface ControlPage {
  readonly id: string
  readonly kind: PageKind
  readonly group: PageGroup
  readonly title: string
  /** control 页对应的卡片 id（= CardControls.id）。 */
  readonly cardID?: string
  /** 页面级标识：卡片已隐藏／未加载。 */
  readonly marker?: "hidden" | "unloaded"
  /** 提供方已撤销：页面保留但不可用，草稿不能保存。 */
  readonly gone?: boolean
}

interface ProviderPageState {
  status: "idle" | "loading" | "ready" | "error"
  baseline?: CardControlValues
  draft?: CardControlValues
  dirty: boolean
  error?: string
}

export function createControlWindow(host: ControlWindowHost): ControlWindow {
  const context = host.context
  /** 本窗口的预览属主令牌：setCardControlPreview 只清自己发过的预览，
   *  旧宿主／旧窗口的迟到 cleanup 不会误清新窗口的草稿。 */
  const previewOwner = {}
  /** 卡片插件随时注册／撤销 controls，这里跟随注册表。 */
  const providers = useCardControls()
  const [opened, setOpened] = createSignal(false)
  const [page, setPage] = createSignal("arrangement")
  const [zone, setZone] = createSignal<Zone>("rail")
  const [selected, setSelected] = createSignal("")
  const [baseline, setBaseline] = createSignal<SidebarCardSettings>({ order: [], hidden: [] })
  /** 布局＋颜色两页共用一份外观草稿：各自页面只编辑自己的字段子集，脏标记按整份草稿算。 */
  const [appearance, setAppearance] = createSignal<SidebarAppearance>({})
  const [cardsDirty, setCardsDirty] = createSignal(false)
  const [appearanceDirty, setAppearanceDirty] = createSignal(false)
  /** 快捷入口草稿：一份 SidebarShortcuts（undefined 类别＝缺省显示），无实时预览，保存后生效。 */
  const [shortcuts, setShortcuts] = createSignal<SidebarShortcuts>({})
  const [shortcutsDirty, setShortcutsDirty] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [providerState, setProviderState] = createSignal<Map<string, ProviderPageState>>(new Map())
  /** 窗口盒与滚动框：由 Window 组件的 ref 赋值，关闭／滚动时用。 */
  let windowBox: BoxRenderable | undefined
  let scroll: ScrollBoxRenderable | undefined
  /** 打开前持有键盘的元素（消息框），关闭时还回去。 */
  let focusBefore: Renderable | null = null
  const [opening, setOpening] = createSignal(false)
  /** 窗口生命周期代号：每次打开／关闭／卸载都递增；迟到响应据此作废，不复用读取序号。 */
  let generation = 0
  /** 每个 provider 的读取序号：只认同一代号内的最新一次回答。 */
  const reads = new Map<string, number>()
  /** 待确认（dirty 询问）中：与 busy 一起挡住新的草稿动作，避免并发对话框竞争。 */
  const [confirming, setConfirming] = createSignal(false)
  /** 曾出现过的 provider id：提供方撤销后页面仍保留（说明＋放弃），不静默丢草稿。 */
  const [knownControls, setKnownControls] = createSignal<string[]>([])

  /** 保存／询问／打开进行中：入口一律用它挡重入。 */
  function blocked(): boolean {
    return busy() || confirming() || opening()
  }

  function theme(): WindowTheme {
    return context.theme
  }

  function toast(variant: "info" | "success" | "warning" | "error", message: string): void {
    context.ui.toast.show({ title: TITLE, message, variant, duration: variant === "error" ? 8000 : 5000 })
  }

  function errorText(error: unknown): string {
    const text = error instanceof Error ? error.message : String(error)
    return text.slice(0, 160) || "未知错误"
  }

  function providerByID(id: string | undefined): CardControls | undefined {
    return id === undefined ? undefined : providers().find((controls) => controls.id === id)
  }

  function loadedIDs(): readonly string[] {
    return host.registrations().map((record) => record.id)
  }

  function isLoaded(id: string): boolean {
    return loadedIDs().includes(id)
  }

  // ---------------------------------------------------------------- 页面模型

  function pages(): ControlPage[] {
    const list: ControlPage[] = [
      { id: "arrangement", kind: "arrangement", group: "sidebar", title: "卡片" },
      { id: "layout", kind: "layout", group: "appearance", title: "布局" },
      { id: "colors", kind: "colors", group: "appearance", title: "颜色" },
      { id: "shortcuts", kind: "shortcuts", group: "entry", title: "快捷入口" },
    ]
    const current = host.fullSettings()
    for (const id of knownControls()) {
      const controls = providerByID(id)
      const marker: ControlPage["marker"] = current.hidden.includes(id)
        ? "hidden"
        : isLoaded(id)
          ? undefined
          : "unloaded"
      list.push({
        id: `control:${id}`,
        kind: "control",
        group: "sidebar",
        title: controls?.title ?? host.labelFor(id),
        cardID: id,
        marker,
        gone: controls === undefined,
      })
    }
    return list
  }

  function currentPage(): ControlPage {
    return pages().find((item) => item.id === page()) ?? pages()[0]!
  }

  function currentGroup(): PageGroup {
    return currentPage().group
  }

  function groupPages(group: PageGroup): ControlPage[] {
    return pages().filter((item) => item.group === group)
  }

  function railItems(): { key: string; label: string }[] {
    return groupPages(currentGroup()).map((item) => ({ key: item.id, label: item.title }))
  }

  function pageDirty(id: string): boolean {
    if (id === "arrangement") return cardsDirty()
    // 布局与颜色共用一份草稿、一个脏标记：任一页的未保存修改在另一页同样可见，
    // 避免「颜色页改了、布局页保存时被顺带写盘」却不提示。
    if (id === "layout" || id === "colors") return appearanceDirty()
    if (id === "shortcuts") return shortcutsDirty()
    const state = providerState().get(id.slice("control:".length))
    return state?.dirty ?? false
  }

  /** 一个保存单元：外观两页共用一份草稿，只算一次。 */
  type SaveUnit = "arrangement" | "appearance" | "shortcuts" | `control:${string}`
  const dirtyUnits = createMemo<SaveUnit[]>(() => {
    const units: SaveUnit[] = []
    if (cardsDirty()) units.push("arrangement")
    if (appearanceDirty()) units.push("appearance")
    if (shortcutsDirty()) units.push("shortcuts")
    for (const [id, state] of providerState()) if (state.dirty) units.push(`control:${id}`)
    return units
  })
  const anyDirty = createMemo(() => dirtyUnits().length > 0)
  function unitPageID(unit: SaveUnit): string {
    return unit === "appearance" ? "layout" : unit
  }
  function unitTitle(unit: SaveUnit): string {
    return pages().find((item) => item.id === unitPageID(unit))?.title ?? unit
  }
  function unitGone(unit: SaveUnit): boolean {
    return pages().find((item) => item.id === unitPageID(unit))?.gone === true
  }
  function discardUnits(units: readonly SaveUnit[]): void {
    for (const unit of units) discardPage(unitPageID(unit))
  }

  // ---------------------------------------------------------------- 排列页

  function arrangementChanged(next: SidebarCardSettings): boolean {
    const saved = completeSidebarCards(baseline(), loadedIDs())
    return !sameSidebarCards({ order: next.order, hidden: next.hidden }, { order: saved.order, hidden: saved.hidden })
  }

  function moveCard(id: string, delta: number): void {
    if (blocked()) return
    const next = changeSidebarCard(host.fullSettings(), id, delta < 0 ? "up" : "down")
    if (next.result !== "ok") return
    host.previewArrangement(next.settings)
    setCardsDirty(arrangementChanged(next.settings))
  }

  function toggleCard(id: string): void {
    if (blocked()) return
    const hidden = host.fullSettings().hidden.includes(id)
    const next = changeSidebarCard(host.fullSettings(), id, hidden ? "show" : "hide")
    host.previewArrangement(next.settings)
    setCardsDirty(arrangementChanged(next.settings))
  }

  function arrangementLines(): OptionLine[] {
    const current = host.fullSettings()
    return current.order.map((id, index) => {
      const hidden = current.hidden.includes(id)
      const loaded = isLoaded(id)
      return {
        id: `card:${id}`,
        title: host.labelFor(id),
        tick: !hidden,
        value: () => `第 ${index + 1} 位`,
        note: () => (loaded ? undefined : "未启用"),
        cycle: (delta: number) => moveCard(id, delta),
        run: () => toggleCard(id),
      }
    })
  }

  // ---------------------------------------------------------------- 布局页

  /** 草稿提交：写草稿、按原始基线算脏、把有效草稿发布给侧栏预览。 */
  function commitAppearance(next: SidebarAppearance): void {
    setAppearance(next)
    const dirty = !sameAppearance(next, appearanceOf(baseline()))
    setAppearanceDirty(dirty)
    host.setAppearanceDraft(dirty ? next : undefined)
  }

  function cycleBar(delta: number): void {
    if (blocked()) return
    const draft = appearance()
    commitAppearance({ ...draft, bar: stepChoice(SHAPE_CHOICES, draft.bar, delta) })
  }

  function cycleBars(id: string, delta: number): void {
    if (blocked()) return
    const draft = appearance()
    const shape = stepChoice(SHAPE_CHOICES, ownCardBar(draft.bars, id), delta)
    // 自有属性写入：`__proto__` 等键同样落成数据属性，不污染原型链。
    commitAppearance({ ...draft, bars: withCardBar(draft.bars, id, shape) })
  }

  function cycleBarWidth(delta: number): void {
    if (blocked()) return
    const draft = appearance()
    commitAppearance({ ...draft, barWidth: stepChoice(BAR_WIDTH_VALUES, draft.barWidth, delta) })
  }

  function cycleBarWidths(id: string, delta: number): void {
    if (blocked()) return
    const draft = appearance()
    const width = stepChoice(BAR_WIDTH_CHOICES, ownCardValue(draft.barWidths, id), delta)
    commitAppearance({ ...draft, barWidths: withCardValue(draft.barWidths, id, width) })
  }

  function cycleLayout(field: SidebarLayoutNumberField | "divider", delta: number): void {
    if (blocked()) return
    const draft = appearance()
    const entry = draft.layout
    const current = field === "divider" ? entry?.divider : entry?.[field]
    commitAppearance({ ...draft, layout: patchLayoutField(entry, field, stepChoice(layoutChoices(field), current, delta)) })
  }

  function cycleCardLayout(id: string, field: SidebarLayoutNumberField | "divider", delta: number): void {
    if (blocked()) return
    const draft = appearance()
    const entry = ownCardValue(draft.cardLayout, id)
    const current = field === "divider" ? entry?.divider : entry?.[field]
    commitAppearance({
      ...draft,
      cardLayout: withCardValue(draft.cardLayout, id, patchLayoutField(entry, field, stepChoice(layoutChoices(field), current, delta))),
    })
  }

  /** 真正渲染进度条的卡片：只给它们形状／宽度控件。 */
  const SHAPE_CARD_IDS: readonly string[] = ["quota", "sessionOverview"]
  /** 进度条宽度由这些卡片自身消费；额度宽度归额度设置管理。 */
  const WIDTH_CARD_IDS: readonly string[] = ["sessionOverview"]
  /** 行内布局（缩进／附加行距／行名宽度／分隔线）由这些卡片消费。 */
  const LAYOUT_CARD_IDS: readonly string[] = ["sessionOverview", "timeline", "subagents", "skill"]
  /** 角色颜色由这些卡片消费；额度颜色归额度设置管理。 */
  const COLOR_CARD_IDS: readonly string[] = ["sessionOverview", "timeline", "subagents", "skill"]
  /** 各卡片实际消费的布局字段：卡片间距只作用于卡片之间，行名宽度只被子代理使用。 */
  const LAYOUT_FIELDS_BY_CARD: Readonly<Record<string, readonly SidebarLayoutNumberField[]>> = {
    sessionOverview: ["lineGap", "indent"],
    timeline: [], // 时间线只消费分隔线，行数由卡片设置管理
    subagents: ["lineGap", "indent", "labelWidth"],
    skill: ["lineGap", "indent"],
  }
  /** 各卡片实际使用的颜色角色。 */
  const COLOR_ROLES_BY_CARD: Readonly<Record<string, readonly SidebarColorRole[]>> = {
    sessionOverview: ["title", "body", "muted", "divider", "bar", "warn"],
    timeline: ["title", "body", "muted", "divider"],
    subagents: ["title", "body", "muted", "divider", "warn"],
    skill: ["title", "body", "muted", "divider"],
  }

  function loadedCards(ids: readonly string[]): string[] {
    return host.fullSettings().order.filter((id) => isLoaded(id) && ids.includes(id))
  }

  /** 有卡片覆盖控件的卡片（隐藏的也可设置），按完整序列排列。 */
  function overrideIDs(): string[] {
    return loadedCards([...new Set([...SHAPE_CARD_IDS, ...WIDTH_CARD_IDS, ...LAYOUT_CARD_IDS, ...COLOR_CARD_IDS])])
  }

  /** 单卡布局字段的来源：单卡 › 整体 › 默认。 */
  function layoutNote(entry: SidebarLayout | undefined, field: SidebarLayoutNumberField | "divider"): string {
    const own = field === "divider" ? entry?.divider : entry?.[field]
    if (own !== undefined) return "单卡"
    const shared = appearance().layout
    const base = field === "divider" ? shared?.divider : shared?.[field]
    return base !== undefined ? "整体" : ""
  }

  function layoutLines(): OptionLine[] {
    const draft = appearance()
    const draftSettings: SidebarCardSettings = { order: [], hidden: [], ...appearanceOf(draft) }
    const lines: OptionLine[] = [
      {
        id: "layout:bar",
        group: "整体",
        title: "进度条形状",
        value: () => shapeTitle(draft.bar, UNSET_TITLE),
        cycle: (delta: number) => cycleBar(delta),
        note: () => "无只隐藏图形，数字保留",
      },
      {
        id: "layout:barWidth",
        title: "进度条宽度",
        value: () => widthTitle(draft.barWidth, UNSET_TITLE),
        cycle: (delta: number) => cycleBarWidth(delta),
        note: () => "固定列数或填满",
      },
    ]
    for (const field of LAYOUT_NUMBER_FIELDS) {
      lines.push({
        id: `layout:${field.key}`,
        title: field.title,
        value: () => layoutFieldTitle(field.key, draft.layout?.[field.key], UNSET_TITLE),
        cycle: (delta: number) => cycleLayout(field.key, delta),
      })
    }
    lines.push({
      id: "layout:divider",
      title: "标题分隔线",
      value: () => dividerTitle(draft.layout?.divider, UNSET_TITLE),
      cycle: (delta: number) => cycleLayout("divider", delta),
    })
    for (const id of overrideIDs()) {
      const withShape = SHAPE_CARD_IDS.includes(id)
      const withWidth = WIDTH_CARD_IDS.includes(id)
      const withLayout = LAYOUT_CARD_IDS.includes(id)
      let first = true
      const group = () => {
        const value = first ? `单卡 · ${host.labelFor(id)}` : undefined
        first = false
        return value
      }
      if (withShape) {
        const resolvedBar = resolveSidebarBar(draftSettings, id)
        const barSource = resolvedBar.source === "card-override" ? "单卡" : resolvedBar.source === "shared" ? "整体" : "默认"
        lines.push({
          id: `layout:bars:${id}`,
          group: group(),
          title: "进度条形状",
          value: () => shapeTitle(ownCardBar(draft.bars, id), INHERIT_TITLE),
          cycle: (delta: number) => cycleBars(id, delta),
          note: () => barSource,
        })
      }
      if (withWidth) {
        const width = ownCardValue(draft.barWidths, id)
        lines.push({
          id: `layout:barWidths:${id}`,
          group: group(),
          title: "进度条宽度",
          value: () => widthTitle(width, INHERIT_TITLE),
          cycle: (delta: number) => cycleBarWidths(id, delta),
          note: () => (width !== undefined ? "单卡" : draft.barWidth !== undefined ? "整体" : "默认"),
        })
      }
      if (withLayout) {
        const entry = ownCardValue(draft.cardLayout, id)
        for (const field of LAYOUT_NUMBER_FIELDS) {
          // 卡片间距是卡片之间的全局值；其余字段按卡片实际支持的范围显示。
          if (field.key === "gap" || !LAYOUT_FIELDS_BY_CARD[id]?.includes(field.key)) continue
          lines.push({
            id: `layout:card:${id}:${field.key}`,
            group: group(),
            title: field.title,
            value: () => layoutFieldTitle(field.key, entry?.[field.key], INHERIT_TITLE),
            cycle: (delta: number) => cycleCardLayout(id, field.key, delta),
            note: () => layoutNote(entry, field.key),
          })
        }
        lines.push({
          id: `layout:card:${id}:divider`,
          group: group(),
          title: "标题分隔线",
          value: () => dividerTitle(entry?.divider, INHERIT_TITLE),
          cycle: (delta: number) => cycleCardLayout(id, "divider", delta),
          note: () => layoutNote(entry, "divider"),
        })
      }
      if (id === "quota") {
        lines.push({
          id: "layout:quota:note",
          info: true,
          title: "额度宽度与颜色在额度窗口中设置。",
          value: () => "",
        })
      }
    }
    return lines
  }

  // ---------------------------------------------------------------- 颜色页

  function setSharedColor(role: SidebarColorRole, value: string | undefined): void {
    const draft = appearance()
    commitAppearance({ ...draft, colors: patchColorRole(draft.colors, role, value) })
  }

  function setCardColor(id: string, role: SidebarColorRole, value: string | undefined): void {
    const draft = appearance()
    commitAppearance({ ...draft, cardColors: withCardValue(draft.cardColors, id, patchColorRole(ownCardValue(draft.cardColors, id), role, value)) })
  }

  /** 自定义颜色输入：只认 #RGB／#RRGGBB，非法明确报错并保持原值。 */
  async function promptColor(role: SidebarColorRole, cardID?: string): Promise<void> {
    if (blocked()) return
    const draft = appearance()
    const entry = cardID === undefined ? draft.colors : ownCardValue(draft.cardColors, cardID)
    const started = generation
    let answer: string | undefined
    setConfirming(true)
    try {
      answer = await context.ui.dialog.prompt({
        title: `${COLOR_ROLE_TITLES[role]}颜色`,
        description: "输入 #RGB 或 #RRGGBB",
        value: entry?.[role] ?? "",
      })
    } finally {
      setConfirming(false)
      focusWindow()
    }
    // 窗口已换代：这次回答不属于当前窗口，什么都不改。
    if (started !== generation) return
    if (answer === undefined) return
    const text = answer.trim()
    if (!isSidebarColor(text)) {
      toast("error", `颜色格式应为 #RGB 或 #RRGGBB`)
      return
    }
    if (cardID === undefined) setSharedColor(role, text)
    else setCardColor(cardID, role, text)
  }

  function colorsLines(): OptionLine[] {
    const draft = appearance()
    const lines: OptionLine[] = []
    let grouped = false
    for (const role of SIDEBAR_COLOR_ROLES) {
      lines.push({
        id: `colors:${role}`,
        group: grouped ? undefined : "整体",
        title: COLOR_ROLE_TITLES[role],
        value: () => colorTitle(draft.colors?.[role], FOLLOW_THEME_TITLE),
        // ← 回到跟随主题（删值）；→／enter 输入自定义颜色。
        cycle: (delta: number) => {
          if (delta < 0) setSharedColor(role, undefined)
          else void promptColor(role)
        },
        run: () => void promptColor(role),
      })
      grouped = true
    }
    for (const id of loadedCards(COLOR_CARD_IDS)) {
      const entry = ownCardValue(draft.cardColors, id)
      let first = true
      for (const role of COLOR_ROLES_BY_CARD[id] ?? SIDEBAR_COLOR_ROLES) {
        lines.push({
          id: `colors:card:${id}:${role}`,
          group: first ? `单卡 · ${host.labelFor(id)}` : undefined,
          title: COLOR_ROLE_TITLES[role],
          value: () => colorTitle(entry?.[role], INHERIT_TITLE),
          cycle: (delta: number) => {
            if (delta < 0) setCardColor(id, role, undefined)
            else void promptColor(role, id)
          },
          run: () => void promptColor(role, id),
        })
        first = false
      }
    }
    return lines
  }

  // ---------------------------------------------------------------- 快捷入口页

  /** 快捷入口的原始基线（缺省类别＝显示；未设置即 undefined）。 */
  function shortcutsBaseline(): SidebarShortcuts | undefined {
    return shortcutsOf(baseline())
  }

  function commitShortcuts(next: SidebarShortcuts | undefined): void {
    setShortcuts(next ?? {})
    setShortcutsDirty(!sameSidebarShortcuts(next, shortcutsBaseline()))
  }

  function toggleShortcut(key: ShortcutCategoryKey, channel: ShortcutChannelKey): void {
    if (blocked()) return
    const draft = shortcuts()
    const visible = draft[key]?.[channel] !== false
    const category: SidebarShortcutCategory = { ...draft[key], [channel]: !visible }
    const next: SidebarShortcuts = { ...draft, [key]: category }
    // 两条通道都回到缺省（显示）时删掉整个类别：与「未设置」保持同一持久化语义。
    if (category.slash !== false && category.palette !== false) delete next[key]
    // 过一次 shortcutsOf：清掉空类别，全缺省时与未设置判为同一状态。
    commitShortcuts(shortcutsOf({ order: [], hidden: [], shortcuts: next }))
  }

  function shortcutsLines(): OptionLine[] {
    const draft = shortcuts()
    const lines: OptionLine[] = []
    for (const key of SIDEBAR_SHORTCUT_CATEGORY_KEYS) {
      let first = true
      for (const channel of SHORTCUT_CHANNEL_KEYS) {
        lines.push({
          id: `shortcuts:${key}:${channel}`,
          group: first ? SHORTCUT_CATEGORY_TITLES[key] : undefined,
          title: SHORTCUT_CHANNEL_TITLES[channel],
          tick: draft[key]?.[channel] !== false,
          value: () => "",
          run: () => toggleShortcut(key, channel),
          note: () => (first ? SHORTCUT_CATEGORY_DESCRIPTIONS[key] : undefined),
        })
        first = false
      }
    }
    return lines
  }

  // ---------------------------------------------------------------- 卡片设置页

  function patchProvider(id: string, patch: Partial<ProviderPageState>): void {
    setProviderState((current) => {
      const next = new Map(current)
      const previous = next.get(id) ?? { status: "idle" as const, dirty: false }
      next.set(id, { ...previous, ...patch })
      return next
    })
  }

  /** 读一个 provider 的值：窗口初始化与切页时调用，只认同一代号内的最新一次回答。 */
  function readProvider(id: string): Promise<void> {
    const controls = providerByID(id)
    if (!controls) return Promise.resolve()
    const started = generation
    const request = (reads.get(id) ?? 0) + 1
    reads.set(id, request)
    patchProvider(id, { status: "loading", error: undefined })
    return (async () => {
      try {
        const values = await controls.read()
        // 窗口换代、更新的读取、或提供方换代：迟到回答一律作废。
        if (started !== generation || reads.get(id) !== request || providerByID(id) !== controls) return
        patchProvider(id, { status: "ready", baseline: values, draft: { ...values }, dirty: false, error: undefined })
      } catch (error) {
        if (started !== generation || reads.get(id) !== request || providerByID(id) !== controls) return
        patchProvider(id, { status: "error", error: errorText(error) })
      }
    })()
  }

  function displayValue(field: CardControlField, value: CardControlValue | undefined): string {
    if (value === undefined) return "—"
    const choice = field.choices.find((item) => item.value === value)
    if (choice) return choice.title
    if (typeof value === "boolean") return value ? "开" : "关"
    return String(value)
  }

  function cycleField(controls: CardControls, field: CardControlField, delta: number): void {
    if (blocked()) return
    const state = providerState().get(controls.id)
    if (!state?.draft) return
    const current = state.draft[field.key]
    let next: CardControlValue
    if (field.choices.length > 0) {
      const values = field.choices.map((item) => item.value)
      next = stepChoice(values, current, delta)
    } else if (typeof current === "number") {
      const min = field.min ?? Number.NEGATIVE_INFINITY
      const max = field.max ?? Number.POSITIVE_INFINITY
      next = Math.max(min, Math.min(max, current + (delta < 0 ? -1 : 1)))
      if (next === current) return
    } else if (typeof current === "boolean") {
      next = !current
    } else return
    const draft: CardControlValues = { ...state.draft, [field.key]: next }
    const dirty = !sameCardControlValues(draft, state.baseline ?? {})
    patchProvider(controls.id, { draft, dirty })
    setCardControlPreview(controls.id, dirty ? draft : undefined, previewOwner)
  }

  /** 纯开关字段：标题里用 [x]，不再占一列显示“开/关”。 */
  function booleanField(field: CardControlField, value: CardControlValue | undefined): boolean {
    if (typeof value === "boolean") return field.choices.length <= 2
    return field.choices.length > 0 && field.choices.every((item) => typeof item.value === "boolean")
  }

  function controlLines(controls: CardControls): OptionLine[] {
    const state = providerState().get(controls.id)
    if (!state || state.status === "idle" || state.status === "loading") {
      return [{ id: "loading", info: true, title: "正在读取卡片设置…", value: () => "" }]
    }
    if (state.status === "error") {
      return [
        { id: "error", info: true, warning: true, title: `读取失败：${state.error ?? "未知错误"}`, value: () => "" },
        { id: "retry", action: true, title: "重试", value: () => "", run: () => void readProvider(controls.id) },
      ]
    }
    const lines: OptionLine[] = []
    let lastGroup: string | undefined
    for (const field of controls.fields) {
      const value = state.draft?.[field.key]
      const tick = booleanField(field, value)
      lines.push({
        id: `field:${field.key}`,
        group: field.group !== lastGroup ? field.group : undefined,
        title: field.title,
        tick: tick ? value === true : undefined,
        value: () => (tick ? "" : displayValue(field, value)),
        note: () => field.description,
        cycle: tick ? undefined : (delta: number) => cycleField(controls, field, delta),
        // 有界数值字段：enter 输入自定义值；其余可切换行 enter 向前循环。
        run: tick
          ? () => cycleField(controls, field, 1)
          : boundedNumber(field, value)
            ? () => void promptField(controls, field)
            : undefined,
      })
      if (field.group !== undefined) lastGroup = field.group
    }
    const actions = controls.actions ?? []
    const actionWidth = Math.max(0, ...actions.map((action) => columnsOf(action.title))) + 4
    for (const [index, action] of actions.entries()) {
      lines.push({
        id: `action:${index}`,
        group: index === 0 ? "操作" : undefined,
        action: true,
        actionWidth,
        title: action.title,
        value: () => "",
        note: () => action.description,
        run: () => void runAction(controls, action),
      })
    }
    if (controls.note) {
      lines.push({ id: "note", info: true, title: controls.note, value: () => "" })
    }
    if (state.error) {
      lines.push({ id: "readback", info: true, warning: true, title: state.error, value: () => "" })
    }
    return lines
  }

  /** 提供方已撤销的页面：保留并说明，草稿不能保存，只能放弃。 */
  function goneLines(cardID: string): OptionLine[] {
    const state = providerState().get(cardID)
    return [
      { id: "gone", info: true, warning: true, title: "插件未启用，无法保存设置。", value: () => "" },
      {
        id: "gone-draft",
        info: true,
        title: state?.dirty ? "本页有未保存的修改，只能放弃后离开。" : "可以直接离开本页。",
        value: () => "",
      },
      {
        id: "gone-discard",
        action: true,
        title: "放弃本页修改",
        value: () => "",
        run: () => {
          discardPage(`control:${cardID}`)
          toast("info", "已放弃本页修改")
        },
      },
    ]
  }

  function bodyLines(): OptionLine[] {
    const current = currentPage()
    if (current.kind === "arrangement") return arrangementLines()
    if (current.kind === "layout") return layoutLines()
    if (current.kind === "colors") return colorsLines()
    if (current.kind === "shortcuts") return shortcutsLines()
    const controls = providerByID(current.cardID)
    if (!controls) return goneLines(current.cardID ?? "")
    return controlLines(controls)
  }

  function selectableIDs(): string[] {
    return bodyLines().filter((line) => !line.info).map((line) => line.id)
  }

  // ---------------------------------------------------------------- 焦点与滚动

  function scrollIntoView(id: string): void {
    queueMicrotask(() => scroll?.scrollChildIntoView(`${ROW_ID}${id}`))
  }

  function scrollBy(delta: number): void {
    scroll?.scrollBy(delta)
  }

  function enterBody(): void {
    setZone("body")
    const ids = selectableIDs()
    if (!ids.includes(selected())) {
      const first = ids[0]
      if (first !== undefined) {
        setSelected(first)
        scrollIntoView(first)
      }
    }
  }

  function moveSelection(delta: number): void {
    const ids = selectableIDs()
    if (ids.length === 0) {
      setSelected("")
      return
    }
    const index = ids.indexOf(selected())
    const next = index === -1 ? (delta < 0 ? ids.length - 1 : 0) : index + delta
    if (next < 0 || next >= ids.length) {
      scrollBy(delta)
      return
    }
    const id = ids[next]!
    setSelected(id)
    scrollIntoView(id)
  }

  /** space／enter 或点击值列：优先动作，其次向前循环。 */
  function useLine(delta: number): void {
    const line = bodyLines().find((item) => item.id === selected())
    if (!line || line.info) return
    if (delta !== 0) {
      line.cycle?.(delta)
      return
    }
    if (line.run) line.run()
    else line.cycle?.(1)
  }

  // ---------------------------------------------------------------- 草稿结算

  /** 数值字段且有界：enter 走对话框输入自定义值（不钳制，非法明确报错）。 */
  function boundedNumber(field: CardControlField, value: CardControlValue | undefined): boolean {
    return typeof value === "number" && (field.min !== undefined || field.max !== undefined)
  }

  /** 自定义数值输入：范围内才接受；非法／越界明确报错并保持原值。 */
  async function promptField(controls: CardControls, field: CardControlField): Promise<void> {
    if (blocked()) return
    const state = providerState().get(controls.id)
    if (!state?.draft) return
    const current = state.draft[field.key]
    const kind = field.integer ? "整数" : "数值"
    const range =
      field.min !== undefined && field.max !== undefined
        ? `${field.min}–${field.max}`
        : field.min !== undefined
          ? `不小于 ${field.min}`
          : field.max !== undefined
            ? `不大于 ${field.max}`
            : undefined
    const started = generation
    let answer: string | undefined
    setConfirming(true)
    try {
      answer = await context.ui.dialog.prompt({
        title: field.title,
        description: range ? `输入 ${range} 的${kind}` : `输入${kind}`,
        value: current === undefined ? "" : String(current),
      })
    } finally {
      setConfirming(false)
      focusWindow()
    }
    if (started !== generation || providerByID(controls.id) !== controls) return
    if (answer === undefined) return
    const text = answer.trim()
    if (text.length === 0) {
      toast("error", "请输入一个数值")
      return
    }
    const value = Number(text)
    if (!Number.isFinite(value)) {
      toast("error", "请输入数字")
      return
    }
    if (field.integer && !Number.isSafeInteger(value)) {
      toast("error", "请输入整数")
      return
    }
    if (field.min !== undefined && value < field.min) {
      toast("error", `范围是 ${range ?? `不小于 ${field.min}`}`)
      return
    }
    if (field.max !== undefined && value > field.max) {
      toast("error", `范围是 ${range ?? `不大于 ${field.max}`}`)
      return
    }
    const draft: CardControlValues = { ...state.draft, [field.key]: value }
    const dirty = !sameCardControlValues(draft, state.baseline ?? {})
    patchProvider(controls.id, { draft, dirty })
    setCardControlPreview(controls.id, dirty ? draft : undefined, previewOwner)
  }

  async function saveProviderPage(id: string, notify = true): Promise<boolean> {
    const controls = providerByID(id)
    const state = providerState().get(id)
    if (!controls || !state?.draft || !state.baseline) {
      toast("error", "这一页没有可保存的修改")
      return false
    }
    const started = generation
    try {
      await controls.save(state.draft, state.baseline)
    } catch (error) {
      toast("error", `保存失败：${errorText(error)}`)
      return false
    }
    let confirmed: CardControlValues
    try {
      confirmed = await controls.read()
    } catch (error) {
      toast("error", `保存失败：${errorText(error)}`)
      return false
    }
    // 窗口已换代或提供方已换代：这次回答不属于当前窗口，什么都不改。
    if (started !== generation || providerByID(id) !== controls) return false
    if (!sameCardControlValues(confirmed, state.draft)) {
      // 不暗中接受外部修改为新基线；保留原草稿，要求用户明确重新读取。
      patchProvider(id, { status: "ready", dirty: true, error: "保存后的值与修改不一致，请重试" })
      toast("error", "保存后的值与修改不一致，请重试")
      return false
    }
    patchProvider(id, { status: "ready", baseline: confirmed, draft: { ...confirmed }, dirty: false, error: undefined })
    setCardControlPreview(id, undefined, previewOwner)
    if (notify) toast("success", "已保存")
    return true
  }

  async function savePage(id: string, notify = true): Promise<boolean> {
    const current = pages().find((item) => item.id === id)
    if (!current) return false
    if (current.gone) {
      toast("error", "插件未启用，无法保存设置")
      return false
    }
    setBusy(true)
    try {
      if (current.kind === "arrangement") {
        const result = await host.saveCards(host.fullSettings(), baseline())
        if (!result.ok) {
          toast("error", result.message ?? "保存失败")
          return false
        }
        finishCardsSave(result, notify)
        return true
      }
      if (current.kind === "layout" || current.kind === "colors") {
        const result = await host.saveAppearance(appearance(), baseline())
        if (!result.ok) {
          toast("error", result.message ?? "保存失败")
          return false
        }
        finishAppearanceSave(result, notify)
        return true
      }
      if (current.kind === "shortcuts") {
        const result = await host.saveShortcuts(shortcuts(), baseline())
        if (!result.ok) {
          toast("error", result.message ?? "保存失败")
          return false
        }
        finishShortcutsSave(result, notify)
        return true
      }
      return await saveProviderPage(current.cardID ?? "", notify)
    } finally {
      setBusy(false)
    }
  }

  function finishCardsSave(result: SaveResult, notify = true): void {
    if (result.baseline) setBaseline(result.baseline)
    setCardsDirty(false)
    if (notify) toast("success", "已保存")
  }

  function finishAppearanceSave(result: SaveResult, notify = true): void {
    if (result.baseline) {
      setBaseline(result.baseline)
      setAppearance(appearanceOf(result.baseline))
    }
    setAppearanceDirty(false)
    host.setAppearanceDraft(undefined)
    if (notify) toast("success", "已保存")
  }

  /** 快捷入口保存后：草稿回到新基线（含归一化后的空类别＝缺省显示）。 */
  function finishShortcutsSave(result: SaveResult, notify = true): void {
    if (result.baseline) {
      setBaseline(result.baseline)
      setShortcuts(shortcutsOf(result.baseline) ?? {})
    }
    setShortcutsDirty(false)
    if (notify) toast("success", "已保存")
  }

  function discardPage(id: string): void {
    if (id === "arrangement") {
      host.previewArrangement(undefined)
      setCardsDirty(false)
      return
    }
    if (id === "layout" || id === "colors") {
      const saved = appearanceOf(baseline())
      setAppearance(saved)
      setAppearanceDirty(false)
      host.setAppearanceDraft(undefined)
      return
    }
    if (id === "shortcuts") {
      setShortcuts(shortcutsBaseline() ?? {})
      setShortcutsDirty(false)
      return
    }
    const cardID = id.slice("control:".length)
    const state = providerState().get(cardID)
    if (state) {
      patchProvider(cardID, state.baseline
        ? { draft: { ...state.baseline }, dirty: false }
        : { draft: undefined, dirty: false, error: undefined })
    }
    setCardControlPreview(cardID, undefined, previewOwner)
  }

  /** 保存所有可保存草稿；任何一处失败就停下，其余草稿保留。 */
  async function saveAllPages(): Promise<boolean> {
    if (busy()) return false
    const started = generation
    const units = dirtyUnits()
    const saveable = units.filter((unit) => !unitGone(unit))
    const gone = units.filter(unitGone)
    if (saveable.length === 0) {
      if (gone.length > 0) toast("warning", `${gone.length} 项设置已不可用，无法保存`)
      else toast("info", "没有未保存的修改")
      return true
    }
    for (const unit of saveable) {
      if (started !== generation) return false
      const ok = await savePage(unitPageID(unit), false)
      if (!ok) return false
    }
    if (dirtyUnits().some((unit) => !unitGone(unit))) {
      toast("error", "部分修改未保存")
      return false
    }
    toast("success", gone.length > 0
      ? `已保存可保存的修改；${gone.length} 项设置已不可用`
      : "已保存全部修改")
    return true
  }

  /** 放弃所有未保存草稿，恢复已保存值。 */
  function discardAllPages(): void {
    if (busy()) return
    const units = dirtyUnits()
    if (units.length === 0) return
    discardUnits(units)
    if (dirtyUnits().length > 0) {
      toast("warning", "部分修改无法放弃")
      return
    }
    toast("info", "已放弃全部修改")
  }

  type DirtyOutcome = "clean" | "saved" | "discarded" | "cancelled"

  /** 当前页自己的 dirty 询问（r 重新读取当前页用）。 */
  async function resolvePageDirty(id: string): Promise<DirtyOutcome> {
    const current = pages().find((item) => item.id === id)
    if (!current || !pageDirty(current.id)) return "clean"
    if (confirming()) return "cancelled"
    setConfirming(true)
    try {
      const options = current.gone
        ? [
            { title: "放弃修改", value: "discard", description: "插件未启用，无法保存" },
            { title: "继续编辑", value: "cancel" },
          ]
        : [
            { title: "保存", value: "save" },
            { title: "放弃修改", value: "discard" },
            { title: "继续编辑", value: "cancel" },
          ]
      const choice = await context.ui.dialog.select<string>({
        title: "未保存的修改",
        placeholder: `${current.title} 有未保存的修改`,
        options,
      })
      if (choice === undefined || choice === "cancel") return "cancelled"
      if (choice === "discard") {
        discardPage(current.id)
        return "discarded"
      }
      return (await savePage(current.id)) ? "saved" : "cancelled"
    } finally {
      setConfirming(false)
      focusWindow()
    }
  }

  /** 整体 dirty 询问：一次处理所有页面的草稿，供关闭／导入／打开其他编辑器使用。 */
  async function resolveDirty(): Promise<DirtyOutcome> {
    const units = dirtyUnits()
    if (units.length === 0) return "clean"
    // 同一时刻只允许一个待确认动作，避免并发对话框竞争草稿。
    if (confirming()) return "cancelled"
    setConfirming(true)
    try {
      const titles = units.map(unitTitle)
      const gone = units.filter(unitGone)
      const options = gone.length > 0
        ? [
            { title: "保存其余修改", value: "save", description: `无法保存：${gone.map(unitTitle).join("、")}` },
            { title: "放弃全部修改", value: "discard" },
            { title: "继续编辑", value: "cancel" },
          ]
        : [
            { title: "保存全部修改", value: "save" },
            { title: "放弃全部修改", value: "discard" },
            { title: "继续编辑", value: "cancel" },
          ]
      const choice = await context.ui.dialog.select<string>({
        title: "未保存的修改",
        placeholder: `共 ${units.length} 处：${titles.join("、")}`,
        options,
      })
      if (choice === undefined || choice === "cancel") return "cancelled"
      if (choice === "discard") {
        discardAllPages()
        return "discarded"
      }
      const saved = await saveAllPages()
      if (!saved) return "cancelled"
      if (gone.length > 0) discardUnits(gone)
      return "saved"
    } finally {
      setConfirming(false)
      focusWindow()
    }
  }

  async function switchTo(nextID: string): Promise<void> {
    setPage(nextID)
    setSelected("")
    const current = pages().find((item) => item.id === nextID)
    if (current?.kind !== "control" || !current.cardID) return
    // 切页保留草稿：已经读过的提供方不再重读，否则会把未保存的 draft 覆盖成基线。
    const state = providerState().get(current.cardID)
    if (!state || state.status === "idle" || state.status === "error") await readProvider(current.cardID)
  }

  async function requestPage(nextID: string): Promise<void> {
    // 草稿按页保留，切页不打断；离开窗口时才统一询问保存。
    if (blocked() || nextID === page()) return
    await switchTo(nextID)
  }

  /** 顶栏分组：切到该组的第一页；单页分组直接进入内容。 */
  async function requestGroup(group: PageGroup): Promise<void> {
    const pages = groupPages(group)
    const first = pages[0]
    if (first === undefined) return
    setZone("rail")
    setSelected("")
    await requestPage(first.id)
    if (pages.length === 1) enterBody()
  }

  /** 从内容返回页面列表；单页分组没有列表，直接关闭。 */
  function backToRail(): void {
    if (groupPages(currentGroup()).length <= 1) void requestClose()
    else setZone("rail")
  }

  function stepGroupID(delta: number): PageGroup {
    const index = Math.max(0, PAGE_GROUPS.findIndex((item) => item.id === currentGroup()))
    return PAGE_GROUPS[(index + delta + PAGE_GROUPS.length) % PAGE_GROUPS.length]!.id
  }

  async function requestClose(): Promise<void> {
    if (blocked()) return
    if ((await resolveDirty()) === "cancelled") return
    finishClose()
  }

  /** 节点本身及所有祖先可见，且不在即将卸载的设置窗口里。 */
  function visibleInTree(node: Renderable): boolean {
    let current: Renderable | null = node
    while (current) {
      if (current.isDestroyed || !current.visible || current === windowBox) return false
      current = current.parent
    }
    return true
  }

  /** 最后兜底：找提示框的 Textarea，排除 InputRenderable 与隐藏面板里的编辑器。 */
  function findPromptEditor(): Renderable | undefined {
    const stack: Renderable[] = [context.renderer.root]
    while (stack.length > 0) {
      const node = stack.pop()!
      if (node.isDestroyed) continue
      const textarea = node instanceof TextareaRenderable || node.constructor?.name === "TextareaRenderable"
      const input = node instanceof InputRenderable || node.constructor?.name === "InputRenderable"
      if (textarea && !input && visibleInTree(node)) return node
      for (const child of node.getChildren()) stack.push(child)
    }
    return undefined
  }

  /**
   * 关闭后把键盘还给打开前的编辑器。窗口卸载和命令面板收尾都可能晚一拍，
   * 立即 focus 会被它们覆盖；旧目标已销毁时回退到当前编辑器。
   */
  function restoreFocus(): void {
    const started = generation
    const previous = focusBefore
    focusBefore = null
    const attempt = (remaining: number) => {
      // 窗口已重新打开或已换代：不要把焦点抢回旧目标。
      if (opened() || started !== generation) return
      const target =
        (previous && !previous.isDestroyed && visibleInTree(previous) ? previous : undefined) ??
        context.renderer.currentFocusedEditor ??
        findPromptEditor() ??
        context.renderer.currentFocusedRenderable
      // 不把焦点还给正在卸载的窗口本身；等下一拍再找提示框。
      if (target && target !== windowBox && !target.isDestroyed) {
        target.focus()
        return
      }
      if (remaining > 0) setTimeout(() => attempt(remaining - 1), 50)
    }
    // 先让 setOpened(false) 的卸载与命令收尾跑完，再恢复焦点。
    setTimeout(() => attempt(3), 50)
  }

  /** 对话框或就地动作结束后把键盘还给本窗口；窗口已关闭时什么都不做。 */
  function focusWindow(): void {
    setTimeout(() => {
      if (!opened() || blocked() || !windowBox || windowBox.isDestroyed) return
      windowBox.focus()
    }, 50)
  }

  function finishClose(restore = true): void {
    // 窗口代号递增：任何在途 read/save 的回答都属于已关闭的窗口，一律作废。
    generation++
    host.previewArrangement(undefined)
    for (const controls of providers()) setCardControlPreview(controls.id, undefined, previewOwner)
    host.setAppearanceDraft(undefined)
    setCardsDirty(false)
    setAppearanceDirty(false)
    setShortcutsDirty(false)
    setOpened(false)
    if (restore) restoreFocus()
    else focusBefore = null
  }

  async function rereadAction(): Promise<void> {
    if (blocked()) return
    if ((await resolveDirty()) === "cancelled") return
    setBusy(true)
    try {
      await host.refreshFromDisk()
    } finally {
      setBusy(false)
    }
    const raw = host.rawSettings()
    setBaseline(raw)
    setAppearance(appearanceOf(raw))
    setCardsDirty(false)
    setAppearanceDirty(false)
    host.setAppearanceDraft(undefined)
    setShortcuts(shortcutsOf(raw) ?? {})
    setShortcutsDirty(false)
  }

  /** 动作行：打开其他编辑器的动作先关窗；就地操作保持窗口并恢复焦点。 */
  async function runAction(
    controls: CardControls,
    action: { title: string; description?: string; closeWindow?: boolean; run(): void | Promise<void> },
  ): Promise<void> {
    if (blocked()) return
    if ((await resolveDirty()) === "cancelled") {
      focusWindow()
      return
    }
    if (action.closeWindow) {
      finishClose(false)
      try {
        await action.run()
      } catch (error) {
        toast("error", `${action.title}失败：${errorText(error)}`)
      }
      return
    }
    setBusy(true)
    try {
      await action.run()
    } catch (error) {
      toast("error", `${action.title}失败：${errorText(error)}`)
    } finally {
      setBusy(false)
      focusWindow()
    }
  }

  async function rereadCurrentPage(): Promise<void> {
    if (blocked()) return
    const current = currentPage()
    if (current.kind === "control") {
      if (!current.cardID || current.gone) {
        toast("info", "插件未启用，无法重新读取")
        return
      }
      // 只重读这张卡的设置页，不影响其他页的草稿。
      if ((await resolvePageDirty(current.id)) === "cancelled") return
      await readProvider(current.cardID)
      return
    }
    // 排列／布局／颜色／快捷入口页：r 会重读整份 cli.json 并丢弃所有草稿，
    // 所以这里必须用整体 dirty 询问，不能只处理当前页。
    if ((await resolveDirty()) === "cancelled") return
    await rereadAction()
  }

  // ---------------------------------------------------------------- 打开／关闭

  async function open(): Promise<void> {
    const route = context.ui.router.current()
    if (route.type !== "session") {
      toast("info", "请先打开会话：/sidebar_setting 会在消息框上方打开。")
      return
    }
    if (opened() || opening()) {
      setZone("rail")
      return
    }
    setOpening(true)
    const started = ++generation
    try {
      // 命令从命令面板触发时，currentFocusedRenderable 可能是即将关闭的面板；
      // 优先记住提示框编辑器，它才是关闭后应该拿回键盘的目标。
      focusBefore = context.renderer.currentFocusedEditor ?? context.renderer.currentFocusedRenderable ?? null
      setOpened(true)
      setPage("arrangement")
      setZone("rail")
      setSelected("")
      setProviderState(new Map())
      reads.clear()
      // 先按磁盘最新值初始化，再用它作原始基线。
      await host.refreshFromDisk()
      // 打开过程中被关闭：这次初始化已作废，不要用旧回答继续。
      if (!opened() || generation !== started) return
      const raw = host.rawSettings()
      setBaseline(raw)
      setAppearance(appearanceOf(raw))
      setCardsDirty(false)
      setAppearanceDirty(false)
      host.setAppearanceDraft(undefined)
      setShortcuts(shortcutsOf(raw) ?? {})
      setShortcutsDirty(false)
      for (const controls of providers()) void readProvider(controls.id)
    } finally {
      setOpening(false)
    }
    // 命令执行完消息框还握着键盘；等它稳定后再取回来。已被关闭时不要再抢焦点。
    setTimeout(() => {
      if (!opened() || !windowBox || windowBox.isDestroyed) return
      windowBox.focus()
    }, 50)
  }

  function dispose(): void {
    generation++
    host.previewArrangement(undefined)
    for (const controls of providers()) setCardControlPreview(controls.id, undefined, previewOwner)
    for (const id of knownControls()) setCardControlPreview(id, undefined, previewOwner)
    host.setAppearanceDraft(undefined)
  }

  /** provider 新出现：记进页面列表（之后撤销也保留页面，不静默丢草稿）。 */
  createEffect(() => {
    for (const controls of providers()) {
      if (!knownControls().includes(controls.id)) setKnownControls((current) => [...current, controls.id])
    }
  })

  // ---------------------------------------------------------------- 窗口外形

  function hint(): string {
    if (blocked()) return "处理中…"
    const kind = currentPage().kind
    const dirty = dirtyUnits().length
    const save = dirty > 0 ? " · s 保存" : ""
    const canBack = zone() === "body" && groupPages(currentGroup()).length > 1
    const tail = `${save} · tab 切换分组 · r 刷新 · esc ${canBack ? "返回" : "关闭"}`
    if (zone() === "rail" && groupPages(currentGroup()).length > 1) return `↑↓ 页面 · → 进入${tail}`
    if (kind === "arrangement") return `space 显隐 · ←→ 排序${tail}`
    if (kind === "layout") return `←→ 调整${tail}`
    if (kind === "colors") return `← 跟随主题 · → 输入颜色${tail}`
    if (kind === "shortcuts") return `space 开关${tail}`
    return `space/enter 使用 · ←→ 调整${tail}`
  }

  function bodyHeader(): string {
    const current = currentPage()
    if (current.kind === "arrangement") {
      const settings = host.fullSettings()
      const hidden = settings.hidden.length
      return `卡片 · ${settings.order.length} 张${hidden > 0 ? `，${hidden} 张隐藏` : ""}`
    }
    if (current.gone) return `${current.title} · 插件未启用`
    if (current.kind === "layout" || current.kind === "colors") return `${current.title} · 整体与单卡`
    const marker =
      current.marker === "hidden" ? " · 已隐藏" : current.marker === "unloaded" ? " · 未启用" : ""
    return `${current.title}${marker}`
  }

  function statusHint(): string {
    if (blocked()) return "处理中…"
    const dirty = dirtyUnits().length
    return dirty > 0 ? `● 未保存 ${dirty}` : ""
  }

  function Window(): JSX.Element {
    const [hasKeyboard, setHasKeyboard] = createSignal(false)
    const [width, setWidth] = createSignal(72)
    const [room, setRoom] = createSignal<number>()
    /** 本组件绘制的盒／滚动框：重绘后旧引用不应清掉新盒的。 */
    let ownBox: BoxRenderable | undefined
    let ownScroll: ScrollBoxRenderable | undefined
    /** 窗口持有键盘且没有被故意抢走：跨断点 resize 后把键盘拿回来。 */
    let keyboardWanted = false
    let resizedThisTurn = false
    const onResize = () => {
      resizedThisTurn = true
      setTimeout(() => {
        resizedThisTurn = false
      }, 0)
    }

    /** 会话列里消息框之上还剩几行：沿父链找消息列，扣掉其他行。 */
    function measureRoom(): void {
      const box = windowBox
      if (!box || box.isDestroyed) return
      let child: Renderable = box
      for (let parent = box.parent; parent; child = parent, parent = parent.parent) {
        const siblings = parent.getChildren()
        const messages = siblings[0]
        if (messages === child || !messages?.getChildren().some((item) => "scrollChildIntoView" in item)) continue
        const otherRows = siblings
          .filter((item) => item !== child && item !== messages)
          .reduce((total, item) => total + item.height, 0)
        const next = Math.max(ROOM_MIN, parent.height - 1 - otherRows - (child.height - box.height))
        if (next !== room()) queueMicrotask(() => setRoom(next))
        return
      }
    }

    onMount(() => {
      context.renderer.root.on("layout-changed", measureRoom)
      context.renderer.on("resize", onResize)
      onCleanup(() => {
        context.renderer.root.off("layout-changed", measureRoom)
        context.renderer.off("resize", onResize)
      })
    })
    onCleanup(() => {
      if (windowBox === ownBox) windowBox = undefined
      if (scroll === ownScroll) scroll = undefined
    })

    // 键盘只在本窗口持有键盘时响应；消息框保留自己的按键。
    context.keymap.layer(() => ({
      target: () => windowBox,
      priority: 10,
      enabled: () => opened() && !blocked(),
      commands: [
        { bind: "up", title: "上一行／上一个页面", group: KEYS, run: () => (zone() === "rail" ? void requestPage(stepPageID(-1)) : moveSelection(-1)) },
        { bind: "down", title: "下一行／下一个页面", group: KEYS, run: () => (zone() === "rail" ? void requestPage(stepPageID(1)) : moveSelection(1)) },
        { bind: "left", title: "上一个页面／上一个值", group: KEYS, run: () => (zone() === "rail" ? void requestPage(stepPageID(-1)) : useLine(-1)) },
        { bind: "right", title: "进入页面／下一个值", group: KEYS, run: () => (zone() === "rail" ? enterBody() : useLine(1)) },
        { bind: "space", title: "使用该行／进入内容", group: KEYS, run: () => (zone() === "body" ? useLine(0) : enterBody()) },
        { bind: "return", title: "使用该行／进入内容", group: KEYS, run: () => (zone() === "body" ? useLine(0) : enterBody()) },
        { bind: "tab", title: "下一个分组", group: KEYS, run: () => void requestGroup(stepGroupID(1)) },
        { bind: "shift+tab", title: "上一个分组", group: KEYS, run: () => void requestGroup(stepGroupID(-1)) },
        { bind: "escape", title: "返回页面列表／关闭", group: KEYS, run: () => (zone() === "body" ? backToRail() : void requestClose()) },
        { bind: "pageup", title: "向上滚动一页", group: KEYS, run: () => scroll?.scrollBy(-(scroll.height || 1)) },
        { bind: "pagedown", title: "向下滚动一页", group: KEYS, run: () => scroll?.scrollBy(scroll.height || 1) },
        { bind: "s", title: "保存全部修改", group: KEYS, run: () => void saveAllPages() },
        { bind: "r", title: "重新读取本页", group: KEYS, run: () => void rereadCurrentPage() },
      ],
    }))

    const narrow = () => width() < NARROW_WIDTH
    const pageItems = () => railItems()
    const groupItems = () => PAGE_GROUPS.map((group) => ({ key: group.id, label: group.title }))
    /** 固定用全部页面的最长标题，切换分组时左导航宽度不跳。 */
    const railLabelWidth = () => Math.max(4, ...pages().map((item) => columnsOf(item.title)))
    /** 只有一组多页时才显示左导航；单页分组直接占满内容区。 */
    const showRail = () => !narrow() && groupPages(currentGroup()).length > 1
    /** 内容区实际可用宽：左侧导航占几列，窄窗交给行自己收缩。 */
    const contentWidth = () => Math.max(6, width() - (showRail() ? railRoomOfWidth(railLabelWidth()) : 0))
    const primaryFg = () => theme().text.action.primary.focused ?? theme().text.base
    const primaryBg = () => theme().background?.action?.primary?.focused ?? theme().text.action.primary.base

    return (
      <box
        ref={(element: BoxRenderable) => {
          windowBox = element
          ownBox = element
          element.on("focused", () => {
            keyboardWanted = true
            setHasKeyboard(true)
          })
          element.on("blurred", () => {
            setHasKeyboard(false)
            // 事件结束后再判断：resize 抢走的拿回来，点击／对话框拿走的让出去。
            queueMicrotask(() => {
              if (windowBox !== element || element.isDestroyed) return
              if (resizedThisTurn && keyboardWanted) element.focus()
              else keyboardWanted = false
            })
          })
          // 重绘／切回会话后新盒就位：窗口仍开着且没有对话框占用键盘时，把键盘拿回来。
          if (opened() && !blocked()) {
            setTimeout(() => {
              if (opened() && !blocked() && windowBox === element && !element.isDestroyed) element.focus()
            }, 50)
          } else if (keyboardWanted) {
            setTimeout(() => {
              if (keyboardWanted && !blocked() && windowBox === element && !element.isDestroyed) element.focus()
            }, 0)
          }
        }}
        focusable
        height={room() ?? DEFAULT_ROOM}
        border
        borderStyle="rounded"
        borderColor={
          hasKeyboard()
            ? (theme().text.action.primary.selected ?? theme().text.action.primary.base)
            : (theme().border?.base ?? theme().text.muted)
        }
        paddingLeft={1}
        paddingRight={1}
        onMouseDown={() => {
          if (!busy()) windowBox?.focus()
        }}
        onSizeChange={function (this: BoxRenderable) {
          // 边框内、左右 padding 之内的宽度。
          const measured = this.width - 4
          if (measured > 0 && measured !== width()) queueMicrotask(() => setWidth(measured))
        }}
      >
        <box flexDirection="row" flexShrink={0}>
          <text fg={theme().text.base} wrapMode="none" selectable={false}>
            <b>{TITLE}</b>
          </text>
          <text fg={theme().text.muted} wrapMode="none" selectable={false}>{"  "}</text>
          <PageStrip
            items={groupItems()}
            chosen={currentGroup()}
            theme={theme()}
            width={Math.max(10, width() - 16)}
            pick={(key) => void requestGroup(key as PageGroup)}
          />
          <box flexGrow={1} />
          <text fg={theme().text.feedback.warning.base} wrapMode="none" selectable={false}>
            {statusHint()}
          </text>
          <text fg={theme().text.muted} wrapMode="none" selectable={false} onMouseUp={() => void requestClose()}>
            {"  esc "}
          </text>
        </box>
        <box flexDirection="row" flexGrow={1} flexBasis={0} minHeight={0} marginTop={1}>
          <Show when={showRail()}>
            <Rail
              items={pageItems()}
              chosen={page()}
              theme={theme()}
              labelWidth={railLabelWidth()}
              pick={(key) => {
                setZone("rail")
                setSelected("")
                void requestPage(key)
              }}
            />
          </Show>
          <box flexDirection="column" flexGrow={1} flexBasis={0} minHeight={0} overflow="hidden">
            <Show when={narrow()}>
              <PageStrip
                items={pageItems()}
                chosen={page()}
                theme={theme()}
                width={Math.max(10, width())}
                pick={(key) => {
                  setZone("rail")
                  setSelected("")
                  void requestPage(key)
                }}
              />
            </Show>
            <text fg={theme().text.muted} wrapMode="none" selectable={false}>
              {bodyHeader()}
            </text>
            <scrollbox
              ref={(element: ScrollBoxRenderable) => {
                scroll = element
                ownScroll = element
              }}
              flexGrow={1}
              flexBasis={0}
              minHeight={0}
            >
              {bodyLines().map((line) => (
                <OptionRow
                  line={line}
                  theme={theme()}
                  active={zone() === "body" && selected() === line.id}
                  width={contentWidth()}
                  press={() => {
                    setZone("body")
                    setSelected(line.id)
                  }}
                  use={() => useLine(0)}
                />
              ))}
            </scrollbox>
          </box>
        </box>
        <box flexDirection="column" marginTop={1} flexShrink={0}>
          <box flexDirection="row" flexWrap="wrap" gap={2}>
            <Show
              when={anyDirty()}
              fallback={
                <text fg={primaryFg()} bg={primaryBg()} wrapMode="none" selectable={false} onMouseUp={() => void requestClose()}>
                  {" 关闭 "}
                </text>
              }
            >
              <text
                fg={primaryFg()}
                bg={primaryBg()}
                wrapMode="none"
                selectable={false}
                onMouseUp={() => void saveAllPages()}
              >
                {" 保存全部 "}
              </text>
              <text fg={theme().text.base} bg={theme().background?.raised.high} wrapMode="none" selectable={false} onMouseUp={() => discardAllPages()}>
                {" 放弃全部 "}
              </text>
            </Show>
          </box>
          <text fg={theme().text.muted} wrapMode="word" selectable={false}>
            {hint()}
          </text>
        </box>
      </box>
    )
  }

  /** 当前分组里当前页的上／下一个页面 id。 */
  function stepPageID(delta: number): string {
    const list = groupPages(currentGroup())
    const index = list.findIndex((item) => item.id === page())
    const base = index === -1 ? 0 : index
    return list[(base + delta + list.length) % list.length]!.id
  }

  const Slot = () => (
    <Show when={opened()}>
      <Window />
    </Show>
  )

  return { open: () => void open(), Slot, dispose }
}
