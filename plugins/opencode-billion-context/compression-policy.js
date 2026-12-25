import { randomUUID } from "node:crypto"

const action = "billion-context.compress"

// 只信任本轮经原生插件路由的会话，不读面板中的舍入百分比或 latest 会话。
async function nearLimit(route, sessionID) {
  if (!route) return false
  try {
    const url = new URL("/__bili/plugin/status", route.origin)
    url.searchParams.set("conversationId", sessionID)
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(2000) })
    if (!response.ok) return false
    const s = await response.json()
    return s.ok === true && !s.fallback && s.conversationId === sessionID &&
      s.contextTokensSource === "usage" && Number.isSafeInteger(s.contextTokensAt) &&
      s.contextTokensAt >= route.start && s.contextTokensAt <= Date.now() &&
      Number.isSafeInteger(s.contextLimit) && s.contextLimit > 0 &&
      Number.isSafeInteger(s.contextTokens) && s.contextTokens >= Math.ceil(s.contextLimit * 0.9)
  } catch {
    return false
  }
}

export function guardedSetup(setup) {
  return async ctx => {
    const routes = new Map()
    const pending = new Map()
    const permission = ctx.permission
    if (!permission?.assert || !permission.hook) throw new Error("上下文压缩需要 OpenCode 2.0.31+ 原生授权接口")
    const gate = await permission.hook("evaluate", event => {
      if (event.action !== action || event.effect === "deny") return
      const request = pending.get(event.resources[0])
      if (!request || request.sessionID !== event.sessionID) return
      event.effect = "ask"
      request.checked = true
    })

    async function approve(tool, args) {
      const route = routes.get(tool.sessionID)
      if (await nearLimit(route, tool.sessionID) && routes.get(tool.sessionID) === route) {
        // 折叠后的占用已改变。同一轮并发调用不能重复消费旧的高水位。
        routes.delete(tool.sessionID)
        return
      }
      const ranges = String(args.content ?? "").match(/^m\d+[–-]m\d+/gm)?.join(", ") ?? "历史消息"
      const resource = `压缩 ${ranges} · ${randomUUID()}`
      const request = { sessionID: tool.sessionID, checked: false }
      pending.set(resource, request)
      try {
        await permission.assert({
          sessionID: tool.sessionID, agent: tool.agent, action, resources: [resource], save: [],
          source: { type: "tool", messageID: tool.messageID, id: tool.id },
        })
        if (!request.checked) throw new Error("未经过单次授权检查，拒绝压缩")
      } finally {
        pending.delete(resource)
      }
    }

    // 包装注册点，静态和动态注册均受控；未识别的新工具不能默认获得写权限。
    const nonCompression = new Set(["acp_status", "acp_cache", "search_context", "decompress", "acp_read_original_image", "acp_retrieve", "acp_rule"])
    const tool = Object.create(ctx.tool)
    tool.transform = register => ctx.tool.transform(editor => register({
      add(def) {
        if (nonCompression.has(def.name)) return editor.add(def)
        return editor.add({
          ...def,
          description: def.description + "\n仅在用户明确要求或上下文达到 90% 时压缩。低于阈值须逐次确认。",
          async execute(args, call) {
            await approve(call, args)
            call.signal?.throwIfAborted()
            return def.execute(args, call)
          },
        })
      },
    }))
    const session = Object.create(ctx.session)
    const routesModel = new Set(["http.request", "experimental.ws.handshake"])
    session.hook = (name, fn) => ctx.session.hook(name, !routesModel.has(name) ? fn : async event => {
      const start = Date.now()
      const id = event.sessionID
      routes.delete(id)
      await fn(event)
      const ws = name === "experimental.ws.handshake"
      const stamped = ws ? event.headers?.["x-bili-plugin-conversation"] : event.request?.headers?.get("x-bili-plugin-conversation")
      if (!id || stamped !== id) return
      const url = new URL(ws ? event.url.replace(/^ws:/, "http:") : event.request.url)
      if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.pathname.startsWith("/bili/")) return
      if (routes.size >= 512) routes.delete(routes.keys().next().value)
      routes.set(id, { origin: url.origin, start })
    })
    try {
      const cleanup = await setup({ ...ctx, tool, session })
      return async () => {
        try { await cleanup?.() } finally { await gate.dispose() }
      }
    } catch (error) {
      await gate.dispose()
      throw error
    }
  }
}
