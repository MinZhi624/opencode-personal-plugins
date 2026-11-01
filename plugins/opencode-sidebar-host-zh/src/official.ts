/**
 * 官方侧栏块与 `cli.json` 插件指令之间的纯函数层。
 *
 * 设计约束：
 * - `cli.json` 的 `plugins` 指令是唯一真相，不额外持久化 officialMode；
 * - 官方块启用时隐藏对应替代卡，官方块关闭时显示替代卡；
 * - 只识别字符串指令；对象条目是插件声明，不参与开关计算。
 */

export const OFFICIAL_SECTION_KEYS = ["context", "limit", "mcp", "todo"] as const
export type OfficialSectionKey = (typeof OFFICIAL_SECTION_KEYS)[number]

export interface OfficialSection {
  readonly key: OfficialSectionKey
  readonly title: string
  readonly pluginID: string
  /** 没有宿主替代卡的官方块（如 Limit）只参与原生开关，不参与缺口检查。 */
  readonly replacementCardID?: string
}

export const OFFICIAL_SECTIONS: readonly OfficialSection[] = [
  { key: "context", title: "Context", pluginID: "opencode.sidebar.context", replacementCardID: "sessionOverview" },
  // OpenCode 2.2+ 的 Limit 块：额度卡已覆盖该信息，替代模式下直接关闭，不复制内部 usage hooks。
  { key: "limit", title: "Limit", pluginID: "opencode.sidebar.limit" },
  { key: "mcp", title: "MCP", pluginID: "opencode.sidebar.mcp", replacementCardID: "official.mcp" },
  { key: "todo", title: "Todo", pluginID: "opencode.sidebar.todo", replacementCardID: "official.todo" },
]

export type OfficialNativeState = Record<OfficialSectionKey, boolean>
export type OfficialMode = "adapter" | "native" | "mixed"

export function nativeOn(): OfficialNativeState {
  return { context: true, limit: true, mcp: true, todo: true }
}

export function nativeOff(): OfficialNativeState {
  return { context: false, limit: false, mcp: false, todo: false }
}

function matches(selector: string, id: string): boolean {
  return selector === "*" || selector === id || (selector.endsWith(".*") && id.startsWith(selector.slice(0, -1)))
}

/** 按顺序应用指令：前缀 `-` 关闭，裸 ID 重新启用；后面的指令覆盖前面的。 */
export function officialStateOf(plugins: unknown): OfficialNativeState {
  const state = nativeOn()
  if (!Array.isArray(plugins)) return state
  for (const entry of plugins) {
    if (typeof entry !== "string") continue
    const disabled = entry.startsWith("-")
    const selector = disabled ? entry.slice(1) : entry
    if (selector.length === 0) continue
    for (const section of OFFICIAL_SECTIONS) {
      if (matches(selector, section.pluginID)) state[section.key] = !disabled
    }
  }
  return state
}

export function sameOfficialState(a: OfficialNativeState, b: OfficialNativeState): boolean {
  return OFFICIAL_SECTION_KEYS.every((key) => a[key] === b[key])
}

export function officialModeOf(state: OfficialNativeState): OfficialMode {
  const on = OFFICIAL_SECTION_KEYS.filter((key) => state[key]).length
  if (on === 0) return "adapter"
  if (on === OFFICIAL_SECTION_KEYS.length) return "native"
  return "mixed"
}

export function officialModeTitle(mode: OfficialMode): string {
  if (mode === "adapter") return "宿主替代"
  if (mode === "native") return "OpenCode 原生"
  return "混合"
}

/** 卡片是否受官方块控制；返回 undefined 表示普通卡片。 */
export function replacementSectionOf(cardID: string): OfficialSection | undefined {
  return OFFICIAL_SECTIONS.find((section) => section.replacementCardID === cardID)
}

/** 替代卡的显示条件：对应官方块已关闭（未知状态按原生开启处理）。 */
export function replacementVisible(cardID: string, state: OfficialNativeState | undefined): boolean | undefined {
  const section = replacementSectionOf(cardID)
  if (section === undefined) return undefined
  return state?.[section.key] === false
}

/** 原生已关但替代卡未加载的缺口（用于诊断，不参与渲染）。 */
export function missingReplacements(state: OfficialNativeState, loadedCardIDs: readonly string[]): OfficialSection[] {
  return OFFICIAL_SECTIONS.filter(
    (section) =>
      section.replacementCardID !== undefined &&
      state[section.key] === false &&
      !loadedCardIDs.includes(section.replacementCardID),
  )
}

/** 切到目标模式需要追加的指令；已经生效的块不重复追加。 */
export function directivesToApply(state: OfficialNativeState, mode: Exclude<OfficialMode, "mixed">): string[] {
  const target = mode === "adapter" ? false : true
  return OFFICIAL_SECTIONS.flatMap((section) => {
    if (state[section.key] === target) return []
    return [target ? section.pluginID : `-${section.pluginID}`]
  })
}

/** 目标模式的完整指令集；供安装器生成参考配置。 */
export function desiredDirectives(mode: Exclude<OfficialMode, "mixed">): string[] {
  return OFFICIAL_SECTIONS.map((section) => (mode === "adapter" ? `-${section.pluginID}` : section.pluginID))
}
