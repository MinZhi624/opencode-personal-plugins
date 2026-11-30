/**
 * 布局／颜色两页的纯字段定义与草稿补丁：只放数据与纯函数，
 * 交互（对话框、预览、脏标记）留在 control-window。
 *
 * 与 ui/appearance.ts 的分工：那边管 bar/bars 形状与从文件提取校验，
 * 这边管宽度、布局数值与角色色，并统一「未设置即删除」的补丁写法。
 * 布局数值范围取自 host-settings 的 SIDEBAR_LAYOUT_LIMITS：界面与文件校验同一份数。
 */
import { SIDEBAR_LAYOUT_LIMITS, type SidebarLayoutNumberField } from "../host-settings.ts"
import {
  type SidebarBarWidth,
  type SidebarColorRole,
  type SidebarColors,
  type SidebarLayout,
} from "../presentation.ts"

/** 进度条宽度可选项（整体行）：填满或固定列数。 */
export const BAR_WIDTH_VALUES: readonly SidebarBarWidth[] = ["fill", 4, 6, 8, 10, 12, 16, 20]

/** 进度条宽度可选项（单卡行）：多一个「跟随整体」（删除覆盖）。 */
export const BAR_WIDTH_CHOICES: readonly (SidebarBarWidth | undefined)[] = [undefined, ...BAR_WIDTH_VALUES]

export function widthTitle(width: SidebarBarWidth | undefined, unset: string): string {
  if (width === undefined) return unset
  return width === "fill" ? "填满可用宽度" : `${width} 列`
}

/** 布局数值字段的界面词（标题与单位共用一份）。 */
export const LAYOUT_NUMBER_FIELDS: readonly { key: SidebarLayoutNumberField; title: string; unit: string }[] = [
  { key: "gap", title: "卡片间距", unit: "空行" },
  { key: "lineGap", title: "卡片内附加行距", unit: "空行" },
  { key: "indent", title: "缩进", unit: "空格" },
  { key: "labelWidth", title: "行名宽度", unit: "字符" },
]

export function layoutUnit(field: SidebarLayoutNumberField): string {
  return LAYOUT_NUMBER_FIELDS.find((item) => item.key === field)?.unit ?? ""
}

/** 数值字段可选项：未设置＋合法范围（含两端）。 */
export function layoutNumberChoices(field: SidebarLayoutNumberField): readonly (number | undefined)[] {
  const { min, max } = SIDEBAR_LAYOUT_LIMITS[field]
  const values: number[] = []
  for (let value = min; value <= max; value++) values.push(value)
  return [undefined, ...values]
}

/** 标题分隔线可选项：未设置＋开／关。 */
export const DIVIDER_CHOICES: readonly (boolean | undefined)[] = [undefined, true, false]

export function dividerTitle(value: boolean | undefined, unset: string): string {
  return value === undefined ? unset : value ? "开" : "关"
}

/** 某个布局字段的可选项（未设置＋合法值）：数值走范围，分隔线走开／关。 */
export function layoutChoices(field: SidebarLayoutNumberField | "divider"): readonly (number | boolean | undefined)[] {
  return field === "divider" ? DIVIDER_CHOICES : layoutNumberChoices(field)
}

/** 某个布局字段的显示词；未设置用调用方给的词（未设置／继承）。 */
export function layoutFieldTitle(
  field: SidebarLayoutNumberField | "divider",
  value: number | boolean | undefined,
  unset: string,
): string {
  if (field === "divider") return dividerTitle(value as boolean | undefined, unset)
  return layoutNumberTitle(value as number | undefined, unset, layoutUnit(field))
}

export function layoutNumberTitle(value: number | undefined, unset: string, unit: string): string {
  return value === undefined ? unset : `${value} ${unit}`
}

/** 六角色的中文名。 */
export const COLOR_ROLE_TITLES: Record<SidebarColorRole, string> = {
  title: "标题",
  body: "正文",
  muted: "次要文字",
  divider: "分隔线",
  bar: "进度条",
  warn: "告警",
}

/** 整体行「没有覆盖」的显示词。 */
export const FOLLOW_THEME_TITLE = "跟随主题"

export function colorTitle(value: string | undefined, unset: string): string {
  return value === undefined ? unset : value
}

/**
 * 布局条目补丁：只改一个字段，未设置即删除该键；
 * 条目清空返回 undefined（等同没有覆盖）。
 */
export function patchLayoutField(
  entry: SidebarLayout | undefined,
  field: SidebarLayoutNumberField | "divider",
  value: number | boolean | undefined,
): SidebarLayout | undefined {
  const next: SidebarLayout = { ...entry }
  if (value === undefined) delete next[field]
  else Object.defineProperty(next, field, { value, enumerable: true, writable: true, configurable: true })
  return Object.keys(next).length > 0 ? next : undefined
}

/** 角色色补丁：未设置即删除该角色；整份清空返回 undefined（跟随主题／继承）。 */
export function patchColorRole(
  colors: SidebarColors | undefined,
  role: SidebarColorRole,
  value: string | undefined,
): SidebarColors | undefined {
  const next: SidebarColors = { ...colors }
  if (value === undefined) delete next[role]
  else Object.defineProperty(next, role, { value, enumerable: true, writable: true, configurable: true })
  return Object.keys(next).length > 0 ? next : undefined
}
