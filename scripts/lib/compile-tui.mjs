import { parseSync, transformAsync } from "@babel/core"
import tsPreset from "@babel/preset-typescript"
import solidPreset from "babel-preset-solid"
import { readdir, readFile, stat, writeFile } from "node:fs/promises"
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path"

const MODULE_MARKER = "// @generated-tui-module by scripts/lib/compile-tui.mjs. Do not edit."
const SHIM_MARKER = "// @generated-tui-shim by scripts/lib/compile-tui.mjs. Do not edit."
const SKIP_DIRECTORIES = new Set(["node_modules", ".git", "test", "tests", "__tests__", "bench", "benches"])
const DECLARATION_FILE = /\.d\.(?:ts|mts|cts)$/i
const SOURCE_FILE = /\.(?:ts|tsx)$/i

async function readOptional(path) {
  try {
    return await readFile(path, "utf8")
  } catch (error) {
    if (error?.code === "ENOENT") return null
    throw error
  }
}

async function pathExists(path) {
  try {
    return (await stat(path)).isFile()
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "EISDIR" || error?.code === "ENOTDIR") return false
    throw error
  }
}

function isGeneratedModule(code) {
  return code.startsWith(MODULE_MARKER)
}

function isGeneratedShim(code) {
  return code.startsWith(SHIM_MARKER)
}

function isDeclarationTarget(value) {
  return DECLARATION_FILE.test(value)
}

function toCompiledPath(path) {
  return path.replace(SOURCE_FILE, ".js")
}

function isInside(root, path) {
  const pathFromRoot = relative(root, path)
  return pathFromRoot !== "" && !pathFromRoot.startsWith("..") && !isAbsolute(pathFromRoot)
}

/**
 * Collect the runtime entry candidates from an export target. Condition objects are
 * searched in the order Node/OpenCode use: import, default, node, then any condition.
 */
function findEntryTarget(value) {
  if (typeof value === "string") return value
  if (Array.isArray(value)) {
    for (const item of value) {
      const target = findEntryTarget(item)
      if (target) return target
    }
    return null
  }
  if (value && typeof value === "object") {
    for (const condition of ["import", "default", "node", "require", "browser"]) {
      if (condition in value) {
        const target = findEntryTarget(value[condition])
        if (target) return target
      }
    }
    for (const target of Object.values(value)) {
      const found = findEntryTarget(target)
      if (found) return found
    }
  }
  return null
}

function rewriteExportTargets(value) {
  if (typeof value === "string") {
    if (isDeclarationTarget(value)) return value
    return value.replace(/\.(ts|tsx)$/i, ".js")
  }
  if (Array.isArray(value)) return value.map(rewriteExportTargets)
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, rewriteExportTargets(child)]))
  }
  return value
}

function detectIndent(source) {
  const match = source.match(/^[\t ]+(?=")/m)
  return match ? match[0] : "  "
}

async function collectSources(directory, pluginRoot, files) {
  const entries = await readdir(directory, { withFileTypes: true })
  entries.sort((left, right) => left.name.localeCompare(right.name))
  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      if (SKIP_DIRECTORIES.has(entry.name)) continue
      await collectSources(path, pluginRoot, files)
      continue
    }
    if (!entry.isFile()) continue
    if (!SOURCE_FILE.test(entry.name) || DECLARATION_FILE.test(entry.name)) continue
    // The package root index re-exports the server entry; it is not TUI code.
    if (path === join(pluginRoot, "index.ts") || path === join(pluginRoot, "index.tsx")) continue
    files.push(path)
  }
}

/**
 * A legacy shim is a JavaScript file that only forwards a TypeScript/TSX module:
 *   export * from "./foo.tsx"
 *   export { default } from "./foo.tsx"
 * It is safe to replace such a file with the real compiled output. Anything else is
 * treated as a production module and must not be overwritten.
 */
function isLegacyShim(code, filename) {
  const stem = filename.replace(/\.js$/i, "")
  const forwardsOwnSource = (specifier) => {
    if (typeof specifier !== "string" || !specifier.startsWith(".")) return false
    const target = resolve(dirname(filename), specifier)
    return target === `${stem}.ts` || target === `${stem}.tsx`
  }
  let ast
  try {
    ast = parseSync(code, { filename, configFile: false, babelrc: false, sourceType: "module" })
  } catch {
    return false
  }
  if (!ast?.program?.body?.length) return false
  let forwarded = false
  for (const statement of ast.program.body) {
    if (statement.type === "ExportAllDeclaration") {
      if (!forwardsOwnSource(statement.source?.value)) return false
      forwarded = true
      continue
    }
    if (statement.type === "ExportNamedDeclaration" && statement.declaration == null && statement.source) {
      if (!forwardsOwnSource(statement.source.value)) return false
      if (!statement.specifiers?.length) return false
      const onlyDefault = statement.specifiers.every(
        (specifier) => specifier.type === "ExportSpecifier" && specifier.exported?.name === "default",
      )
      if (!onlyDefault) return false
      forwarded = true
      continue
    }
    return false
  }
  return forwarded
}

function rewriteSpecifier(specifier, filename, files) {
  if (!specifier.startsWith("./") && !specifier.startsWith("../")) return null
  const match = /^([^?#]*)([?#].*)?$/.exec(specifier)
  if (!match) return null
  const pathPart = match[1]
  const suffix = match[2] ?? ""
  if (!pathPart) return null
  const target = resolve(dirname(filename), pathPart)
  if (/\.(ts|tsx)$/i.test(pathPart)) {
    if (!files.has(target)) return null
    return pathPart.replace(/\.(ts|tsx)$/i, ".js") + suffix
  }
  if (extname(pathPart) === "") {
    if (files.has(`${target}.ts`)) return `${pathPart}.js${suffix}`
    if (files.has(`${target}.tsx`)) return `${pathPart}.js${suffix}`
  }
  return null
}

function makeRewritePlugin(files) {
  return ({ types: t }) => ({
    visitor: {
      ImportDeclaration(path, state) {
        const node = path.node
        if (node.importKind === "type" || node.importKind === "typeof") return
        const next = rewriteSpecifier(node.source.value, state.file.opts.filename, files)
        if (next) node.source.value = next
      },
      ExportNamedDeclaration(path, state) {
        const node = path.node
        if (!node.source || node.exportKind === "type") return
        const next = rewriteSpecifier(node.source.value, state.file.opts.filename, files)
        if (next) node.source.value = next
      },
      ExportAllDeclaration(path, state) {
        const node = path.node
        if (!node.source) return
        const next = rewriteSpecifier(node.source.value, state.file.opts.filename, files)
        if (next) node.source.value = next
      },
      CallExpression(path, state) {
        const node = path.node
        if (!t.isImport(node.callee)) return
        const argument = node.arguments[0]
        if (t.isStringLiteral(argument)) {
          const next = rewriteSpecifier(argument.value, state.file.opts.filename, files)
          if (next) argument.value = next
          return
        }
        if (t.isTemplateLiteral(argument) && argument.expressions.length === 0) {
          const quasi = argument.quasis[0]
          const next = rewriteSpecifier(quasi.value.cooked ?? quasi.value.raw, state.file.opts.filename, files)
          if (next) {
            quasi.value.cooked = next
            quasi.value.raw = next
          }
        }
      },
    },
  })
}

async function compileSource(filename, source, files) {
  const presets = []
  if (/\.tsx$/i.test(filename)) {
    presets.push([solidPreset, { moduleName: "@opentui/solid", generate: "universal" }])
  }
  presets.push([tsPreset])
  const result = await transformAsync(source, {
    filename,
    configFile: false,
    babelrc: false,
    sourceMaps: false,
    presets,
    plugins: [makeRewritePlugin(files)],
  })
  if (!result?.code) throw new Error(`Babel produced no output for ${filename}`)
  return `${MODULE_MARKER}\n${result.code}`
}

/**
 * Whether the compiled module exports a runtime `default`. This is read from the AST so
 * comments, strings, and type-only exports cannot produce a false positive.
 */
function hasRuntimeDefaultExport(code, filename) {
  const ast = parseSync(code, { filename, configFile: false, babelrc: false, sourceType: "module" })
  for (const statement of ast?.program?.body ?? []) {
    if (statement.type === "ExportDefaultDeclaration") return true
    if (statement.type === "ExportNamedDeclaration" && statement.exportKind !== "type") {
      const specifiers = statement.specifiers ?? []
      for (const specifier of specifiers) {
        if (specifier.exportKind === "type") continue
        if (specifier.exported?.name === "default") return true
      }
    }
  }
  return false
}

async function loadPlugin(pluginsRoot, directoryName) {
  const pluginRoot = join(pluginsRoot, directoryName)
  const packagePath = join(pluginRoot, "package.json")
  const packageText = await readOptional(packagePath)
  if (packageText == null) return null
  let manifest
  try {
    manifest = JSON.parse(packageText)
  } catch (error) {
    throw new Error(`Invalid package.json in ${pluginRoot}: ${error.message}`)
  }

  const tuiExport = manifest.exports?.["./tui"]
  let entryTarget = tuiExport == null ? null : findEntryTarget(tuiExport)
  let hasTuiExport = entryTarget != null
  if (!entryTarget) {
    // Fallback for a package that has no "./tui" export but does have an explicit
    // root TUI entry. A bare directory is not enough.
    for (const candidate of ["tui.ts", "tui.tsx"]) {
      if (await pathExists(join(pluginRoot, candidate))) {
        entryTarget = `./${candidate}`
        break
      }
    }
  }
  if (!entryTarget) return null

  const entry = resolve(pluginRoot, entryTarget)
  if (!isInside(pluginRoot, entry) || isDeclarationTarget(entryTarget)) {
    throw new Error(`Invalid TUI entrypoint for ${pluginRoot}: ${entryTarget}`)
  }
  if (!(await pathExists(entry))) {
    throw new Error(`TUI entrypoint not found for ${pluginRoot}: ${entryTarget}`)
  }

  const files = []
  await collectSources(pluginRoot, pluginRoot, files)
  return { pluginRoot, packagePath, packageText, manifest, entry, entryTarget, hasTuiExport, files }
}

async function preflight(plugin) {
  for (const filename of plugin.files) {
    const source = await readFile(filename, "utf8")
    const compiledPath = toCompiledPath(filename)
    const existing = await readOptional(compiledPath)
    if (isGeneratedShim(source)) {
      throw new Error(`Cannot compile an old compatibility shim; stage a clean source copy first: ${filename}`)
    }
    if (existing != null && !isGeneratedModule(existing) && !isLegacyShim(existing, compiledPath)) {
      throw new Error(`Refusing to overwrite non-shim module: ${compiledPath}`)
    }
  }
}

async function compilePlugin(plugin, files) {
  await preflight(plugin)
  for (const filename of plugin.files) {
    const source = await readFile(filename, "utf8")
    const compiled = await compileSource(filename, source, files)
    await writeFile(toCompiledPath(filename), compiled, "utf8")
    // Keep old TS/TSX URLs byte-for-byte unchanged for already-open TUIs and
    // third-party direct imports. New package entrypoints use the compiled JS graph.
  }

  if (plugin.hasTuiExport) {
    const next = structuredClone(plugin.manifest)
    next.exports["./tui"] = rewriteExportTargets(next.exports["./tui"])
    const serialized = `${JSON.stringify(next, null, detectIndent(plugin.packageText))}${plugin.packageText.endsWith("\n") ? "\n" : ""}`
    if (serialized !== plugin.packageText) await writeFile(plugin.packagePath, serialized, "utf8")
  }

  const runtimeEntry = toCompiledPath(plugin.entry)
  const entryCode = await readOptional(runtimeEntry)
  if (entryCode == null) throw new Error(`Compiled TUI entrypoint not found: ${runtimeEntry}`)
  if (!hasRuntimeDefaultExport(entryCode, runtimeEntry)) {
    throw new Error(`TUI entrypoint has no runtime default export: ${runtimeEntry}`)
  }

  return {
    plugin: plugin.manifest.name ?? basename(plugin.pluginRoot),
    entrypoint: relative(plugin.pluginRoot, runtimeEntry).replaceAll("\\", "/"),
    modules: plugin.files.length,
  }
}

/**
 * Precompile the TUI modules of every plugin under `pluginsRoot` in place.
 *
 * The input is expected to be a staged runtime copy, never the source tree. Each
 * `.ts`/`.tsx` file gets a same-stem `.js` module. The package's "./tui" export
 * selects the compiled graph; original TypeScript paths stay unchanged for old
 * clients. Never replace them with new barrels during a live plugin update.
 */
export async function compileTuiPlugins(pluginsRoot) {
  const root = resolve(pluginsRoot)
  const entries = await readdir(root, { withFileTypes: true })
  entries.sort((left, right) => left.name.localeCompare(right.name))
  const results = []
  const plugins = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (SKIP_DIRECTORIES.has(entry.name)) continue
    const plugin = await loadPlugin(root, entry.name)
    if (!plugin) continue
    plugins.push(plugin)
  }
  // Specifier rewriting must see every TUI module, including cross-plugin imports such
  // as a sidebar card reaching `../../opencode-sidebar-host-zh/src/register-card.ts`.
  const files = new Set(plugins.flatMap((plugin) => plugin.files))
  for (const plugin of plugins) {
    results.push(await compilePlugin(plugin, files))
  }
  return results
}
