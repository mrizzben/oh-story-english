"use strict"

const fs = require("node:fs")
const path = require("node:path")
const { spawnSync } = require("node:child_process")

const CURRENT_AGENTS_VERSION = 51

function readSentinel(root) {
  const file = path.join(root, ".story-deployed")
  if (!fs.existsSync(file)) return null
  let text = ""
  try {
    text = fs.readFileSync(file, "utf8")
  } catch {
    return {}
  }
  const fields = {}
  for (const rawLine of text.split(/\r?\n/)) {
    const idx = rawLine.indexOf(":")
    if (idx <= 0) continue
    const key = rawLine.slice(0, idx).trim()
    if (!key || Object.prototype.hasOwnProperty.call(fields, key)) continue
    let value = rawLine.slice(idx + 1).trim()
    if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
      value = value.slice(1, -1).trim()
    }
    fields[key] = value
  }
  return fields
}

function agentsVersionNotice(root, options = {}) {
  const sentinel = options.sentinel !== undefined ? options.sentinel : readSentinel(root)
  if (sentinel === null) return ""
  const setupCmd = options.setupCommand || "/story-setup"
  const versionRaw = sentinel.agents_version || ""
  if (!/^[0-9]+$/.test(versionRaw)) {
    return `[WARN] .story-deployed is missing a numeric agents_version. Re-run ${setupCmd}.`
  }
  const version = Number.parseInt(versionRaw, 10)
  if (version < CURRENT_AGENTS_VERSION) {
    return `[WARN] story-setup agents_version=${version} is older than v${CURRENT_AGENTS_VERSION}. Re-run ${setupCmd} to refresh hooks, agents, and references (start a new session after deploying).`
  }
  if (version > CURRENT_AGENTS_VERSION) {
    return `[WARN] story-setup agents_version=${version} is newer than this hook supports (v${CURRENT_AGENTS_VERSION}). Do not downgrade; update oh-story first.`
  }
  return ""
}

function realpathNative(value) {
  return typeof fs.realpathSync.native === "function"
    ? fs.realpathSync.native(value)
    : fs.realpathSync(value)
}

function canonicalPath(value) {
  let cur = path.resolve(value)
  const tail = []
  while (true) {
    try {
      const real = realpathNative(cur)
      return tail.length ? path.join(real, ...tail.reverse()) : real
    } catch {
      const parent = path.dirname(cur)
      if (parent === cur) return path.resolve(value)
      tail.push(path.basename(cur))
      cur = parent
    }
  }
}

function existingDir(value) {
  if (typeof value !== "string" || !value.trim()) return null
  try {
    const resolved = realpathNative(path.resolve(value))
    return fs.statSync(resolved).isDirectory() ? resolved : null
  } catch {
    return null
  }
}

function safeRelative(root, target) {
  try {
    const isInsideRel = (rel) =>
      Boolean(rel) && rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel)
    const rel = path.relative(path.resolve(root), path.resolve(target))
    if (isInsideRel(rel)) return rel.split(path.sep).join("/")
    const canonRel = path.relative(canonicalPath(root), canonicalPath(target))
    if (isInsideRel(canonRel)) return canonRel.split(path.sep).join("/")
    return String(target)
  } catch {
    return String(target)
  }
}

function resolveTarget(root, target, base = root) {
  const normalized = String(target || "").replace(/\\/g, "/")
  if (path.isAbsolute(normalized)) return path.resolve(normalized)
  if (/^[A-Za-z]:\//.test(normalized)) return "/" + path.win32.normalize(normalized).replace(/\\/g, "/")
  return path.resolve(base || root, normalized)
}

function firstLine(file) {
  try {
    return fs.readFileSync(file, "utf8").split(/\r?\n/, 1)[0].trim()
  } catch {
    return ""
  }
}

const SKIP_DISCOVERY_DIRS = new Set(["node_modules", "deconstructions", "benchmarks"])

function isSkippedDiscoveryEntry(name) {
  return name.startsWith(".") || SKIP_DISCOVERY_DIRS.has(name)
}

function findFirst(base, maxDepth, predicate) {
  // maxDepth matches `find -maxdepth N`: direct children of root are depth 1.
  if (maxDepth <= 0) return null
  let entries = []
  try {
    entries = fs.readdirSync(base, { withFileTypes: true })
  } catch {
    return null
  }
  for (const entry of entries) {
    if (isSkippedDiscoveryEntry(entry.name)) continue
    const full = path.join(base, entry.name)
    if (predicate(full, entry)) return full
  }
  if (maxDepth === 1) return null
  for (const entry of entries) {
    if (!entry.isDirectory() || isSkippedDiscoveryEntry(entry.name)) continue
    const found = findFirst(path.join(base, entry.name), maxDepth - 1, predicate)
    if (found) return found
  }
  return null
}

function discoverActiveBook(root) {
  const declared = firstLine(path.join(root, ".active-book"))
  if (declared) {
    const candidate = existingDir(resolveTarget(root, declared))
    if (candidate) {
      const rel = path.relative(existingDir(root) || path.resolve(root), candidate)
      if (!rel.startsWith("..") && !path.isAbsolute(rel)) return candidate
    }
  }
  const tracking = findFirst(root, 4, (_full, entry) => entry.isDirectory() && entry.name === "tracking")
  if (tracking) return path.dirname(tracking)
  const manuscript = findFirst(root, 4, (_full, entry) => entry.isDirectory() && entry.name === "manuscript")
  if (manuscript) return path.dirname(manuscript)
  const draft = findFirst(root, 4, (_full, entry) => entry.isFile() && entry.name === "draft.md")
  if (draft) return path.dirname(draft)
  const sectionOutline = findFirst(root, 4, (_full, entry) => entry.isFile() && entry.name === "section-outline.md")
  return sectionOutline ? path.dirname(sectionOutline) : null
}

function discoverAllBooks(root) {
  const books = new Map()
  function walk(base, depth) {
    if (depth <= 0) return
    let entries = []
    try { entries = fs.readdirSync(base, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (isSkippedDiscoveryEntry(entry.name)) continue
      const full = path.join(base, entry.name)
      if (entry.isDirectory() && (entry.name === "tracking" || entry.name === "manuscript")) {
        books.set(path.dirname(full), path.dirname(full))
      } else if (entry.isFile() && entry.name === "draft.md") {
        books.set(path.dirname(full), path.dirname(full))
      }
    }
    if (depth === 1) return
    for (const entry of entries) {
      if (!entry.isDirectory() || isSkippedDiscoveryEntry(entry.name)) continue
      walk(path.join(base, entry.name), depth - 1)
    }
  }
  walk(root, 4)
  return [...books.values()]
}

function inspectTrackingCheckpoint(book, requireState = false, expectedLastCommitted = null) {
  const state = path.join(book, "tracking", "_tracking-state.json")
  if (!fs.existsSync(state)) {
    return {
      hard: requireState
        ? "tracking/_tracking-state.json is missing; migrate an existing project with /story-import legacy tracking migration (no full re-analysis needed), or initialize a new book with tracking_commit.js init"
        : null,
      warnings: [],
    }
  }
  let document
  try {
    document = JSON.parse(fs.readFileSync(state, "utf8"))
  } catch {
    return {
      hard: "tracking/_tracking-state.json cannot be parsed; stop writing prose and run /story-import again; do not guess or hand-repair state",
      warnings: [],
    }
  }
  if (!document || typeof document !== "object" || Array.isArray(document) || document.schema_version !== 4) {
    return {
      hard: "tracking/_tracking-state.json is not schema_version=4; stop writing prose and run /story-import again; old-format compatibility is not kept",
      warnings: [],
    }
  }
  if (!Number.isInteger(document.state_revision)) {
    return {
      hard: "tracking/_tracking-state.json is missing an integer state_revision; stop writing prose and run /story-import again",
      warnings: [],
    }
  }
  if (expectedLastCommitted !== null && !Number.isInteger(document.last_committed_chapter)) {
    return {
      hard: "tracking/_tracking-state.json is missing an integer last_committed_chapter; stop writing prose and run /story-import again",
      warnings: [],
    }
  }

  // These two signals are collaboration/flexibility checks (the author may hand-edit
  // tracking notes or intentionally draft out of order), so they warn instead of blocking.
  const warnings = []
  const context = path.join(book, "tracking", "context.md")
  let contextRevision = null
  try {
    const match = fs.readFileSync(context, "utf8").match(/Revision\s*:\s*(\d+)/i)
    if (match) contextRevision = Number(match[1])
  } catch {}
  if (contextRevision !== document.state_revision) {
    const shown = contextRevision === null ? "missing" : contextRevision
    warnings.push(
      `tracking/context.md revision ${shown} does not match state_revision ${document.state_revision} in tracking/_tracking-state.json — confirm whether the author hand-edited tracking files; to rebuild derived views from JSON, submit a mode=revision transaction (expected_state_revision taken from the state_revision field in tracking/_tracking-state.json)`
    )
  }
  if (expectedLastCommitted !== null) {
    // The chapter is already inside committed range: this is a rewrite/rename/draft backup, not a first creation.
    if (expectedLastCommitted >= document.last_committed_chapter && document.last_committed_chapter !== expectedLastCommitted) {
      warnings.push(
        `Tracking is committed through chapter ${document.last_committed_chapter}, but chapter ${expectedLastCommitted + 1} is being created first — confirm whether the author intentionally skipped a chapter; if chapter ${expectedLastCommitted} was missed, commit its tracking transaction first`
      )
    }
  }
  return { hard: null, warnings }
}

function trackingCheckpointIssue(book, requireState = false, expectedLastCommitted = null) {
  return inspectTrackingCheckpoint(book, requireState, expectedLastCommitted).hard
}

function continuityFindings(root) {
  const messages = []
  for (const book of discoverAllBooks(root)) {
    const manuscriptDir = path.join(book, "manuscript")
    let chapters = []
    try {
      chapters = fs.readdirSync(manuscriptDir)
        .filter((file) => /^chapter-0*\d+(?:[-_].+)?\.md$/i.test(file))
        .map((file) => path.join(manuscriptDir, file))
    } catch {}

    const context = path.join(book, "tracking", "context.md")
    const checkpoint = inspectTrackingCheckpoint(book, chapters.length > 0)
    if (checkpoint.hard) {
      messages.push(`[continuity] ${safeRelative(root, book)}: ${checkpoint.hard}.`)
    }
    for (const warning of checkpoint.warnings) {
      messages.push(`[continuity] ${safeRelative(root, book)}: ${warning}.`)
    }
    if (chapters.length && fs.existsSync(context)) {
      try {
        const newest = Math.max(...chapters.map((file) => fs.statSync(file).mtimeMs))
        const contextTime = fs.statSync(context).mtimeMs
        if (newest > contextTime + 1000) {
          const latest = chapters.reduce((left, right) => fs.statSync(left).mtimeMs > fs.statSync(right).mtimeMs ? left : right)
          messages.push(`[continuity] ${safeRelative(root, book)}: manuscript was updated with "${path.basename(latest)}" but tracking/context.md is older — submit a tracking_commit.js transaction for that chapter, pass check, then continue; do not hand-edit context.md/foreshadowing.md separately.`)
        }
      } catch {}
    }

    // Context budget: tracking_commit.js rebuilds context.md as a whole; hard cap is 12288 bytes.
    if (fs.existsSync(context)) {
      try {
        const contextSize = fs.statSync(context).size
        if (contextSize > 12288) {
          messages.push(`[continuity] ${safeRelative(root, book)}: tracking/context.md is ${contextSize} bytes, over the 12288-byte continuity budget — submit a mode=revision transaction so tracking_commit.js rebuilds it; do not edit or append by hand.`)
        }
      } catch {}
    }

    const titles = new Map()
    for (const chapter of chapters) {
      const match = path.basename(chapter, ".md").match(/^chapter-0*\d+[_\- ]+(.+)$/i)
      if (!match) continue
      const title = match[1].trim()
      if (title) titles.set(title, [...(titles.get(title) || []), path.basename(chapter)])
    }
    for (const [title, files] of titles.entries()) {
      if (files.length > 1) {
        messages.push(`[continuity] ${safeRelative(root, book)}: ${files.length} chapters share the title "${title}" (${files.join(", ").slice(0, 60)}); consider renaming.`)
      }
    }
  }
  return messages
}

function readShellWord(value, start) {
  let word = ""
  let quote = ""
  let escaped = false
  let started = false
  let index = start
  for (; index < value.length; index++) {
    const ch = value[index]
    if (escaped) {
      word += ch
      escaped = false
      started = true
      continue
    }
    if (ch === "\\" && quote !== "'") {
      word += ch
      escaped = true
      started = true
      continue
    }
    if (quote) {
      if (ch === quote) quote = ""
      else word += ch
      started = true
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      started = true
      continue
    }
    if ([" ", "\t", "\r", "\n", ";", "&", "|", "<", ">", "(", ")"].includes(ch)) break
    word += ch
    started = true
  }
  return { word: started ? word : "", next: index }
}

function readHeredocDelimiter(value, start) {
  let word = ""
  let quote = ""
  let escaped = false
  let started = false
  let index = start
  for (; index < value.length; index++) {
    const ch = value[index]
    if (escaped) {
      word += ch
      escaped = false
      started = true
      continue
    }
    if (ch === "\\" && quote !== "'") {
      const next = value[index + 1] || ""
      if (quote === '"' && !["$", "`", '"', "\\", "\n"].includes(next)) {
        word += ch
      } else {
        escaped = true
      }
      started = true
      continue
    }
    if (quote) {
      if (ch === quote) quote = ""
      else word += ch
      started = true
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      started = true
      continue
    }
    if ([" ", "\t", "\r", "\n", ";", "&", "|", "<", ">", "(", ")"].includes(ch)) break
    word += ch
    started = true
  }
  return { word: started ? word : "", next: index }
}

function heredocDeclarations(line) {
  const declarations = []
  let quote = ""
  let escaped = false
  for (let index = 0; index < line.length; index++) {
    const ch = line[index]
    if (escaped) {
      escaped = false
      continue
    }
    if (ch === "\\" && quote !== "'") {
      escaped = true
      continue
    }
    if (quote) {
      if (ch === quote) quote = ""
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (ch !== "<" || line[index + 1] !== "<" || line[index - 1] === "<" || line[index + 2] === "<") continue
    let cursor = index + 2
    let stripTabs = false
    if (line[cursor] === "-") {
      stripTabs = true
      cursor++
    }
    while (line[cursor] === " " || line[cursor] === "\t") cursor++
    const parsed = readHeredocDelimiter(line, cursor)
    if (parsed.word) declarations.push({ delimiter: parsed.word, stripTabs })
    index = Math.max(index, parsed.next - 1)
  }
  return declarations
}

function maskHeredocBodies(command) {
  const pending = []
  return String(command).split("\n").map((line) => {
    if (pending.length) {
      const current = pending[0]
      const comparable = current.stripTabs ? line.replace(/^\t+/, "") : line
      if (comparable === current.delimiter) {
        pending.shift()
        return line
      }
      return " ".repeat(line.length)
    }
    pending.push(...heredocDeclarations(line))
    return line
  }).join("\n")
}

function commandWordIndex(words) {
  let index = 0
  while (index < words.length) {
    while (index < words.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[index]) || words[index] === "noglob")) index++
    if (words[index] === "command") {
      index++
      while (index < words.length) {
        const option = words[index]
        if (option === "--") { index++; break }
        if (option === "-v" || option === "-V" || /^-[p]*[vV]/.test(option)) return words.length
        if (option === "-p" || /^-p+$/.test(option)) { index++; continue }
        break
      }
      continue
    }
    if (words[index] === "env") {
      index++
      while (index < words.length) {
        const option = words[index]
        if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(option) || ["-i", "--ignore-environment"].includes(option)) {
          index++
          continue
        }
        if (option === "-u" || option === "--unset") {
          index += 2
          continue
        }
        if (option.startsWith("--unset=") || (/^-u.+/.test(option) && option !== "-u")) {
          index++
          continue
        }
        if (option === "--") index++
        break
      }
      continue
    }
    break
  }
  return index
}

function nestedShellCommand(args) {
  const valueOptions = new Set(["-o", "+o", "-O", "+O"])
  for (let index = 0; index < args.length; index++) {
    const option = args[index]
    if (option === "--") return ""
    if (option === "-c" || (/^-[^-]+$/.test(option) && option.slice(1).includes("c"))) {
      return args[index + 1] || ""
    }
    if (valueOptions.has(option)) {
      index++
      continue
    }
    if (!option.startsWith("-") && !option.startsWith("+")) break
  }
  return ""
}

function commandSubstitutions(command) {
  const value = String(command)
  const substitutions = []
  let quote = ""
  let escaped = false
  for (let index = 0; index < value.length; index++) {
    const ch = value[index]
    if (escaped) {
      escaped = false
      continue
    }
    if (ch === "\\" && quote !== "'") {
      escaped = true
      continue
    }
    if (quote === "'") {
      if (ch === "'") quote = ""
      continue
    }
    if (ch === '"') {
      quote = quote === '"' ? "" : '"'
      continue
    }
    if (!quote && ch === "'") {
      quote = "'"
      continue
    }
    if (ch === "$" && value[index + 1] === "(" && value[index + 2] !== "(") {
      let depth = 1
      let innerQuote = ""
      let innerEscaped = false
      let end = index + 2
      for (; end < value.length; end++) {
        const inner = value[end]
        if (innerEscaped) { innerEscaped = false; continue }
        if (inner === "\\" && innerQuote !== "'") { innerEscaped = true; continue }
        if (innerQuote) {
          if (inner === innerQuote) innerQuote = ""
          continue
        }
        if (inner === '"' || inner === "'") { innerQuote = inner; continue }
        if (inner === "(") depth++
        else if (inner === ")" && --depth === 0) break
      }
      if (depth === 0) {
        substitutions.push(value.slice(index + 2, end))
        index = end
      }
      continue
    }
    if (ch === "`") {
      let end = index + 1
      let tickEscaped = false
      for (; end < value.length; end++) {
        const inner = value[end]
        if (tickEscaped) { tickEscaped = false; continue }
        if (inner === "\\") { tickEscaped = true; continue }
        if (inner === "`") break
      }
      if (end < value.length) {
        substitutions.push(value.slice(index + 1, end))
        index = end
      }
    }
  }
  return substitutions
}

// keepAll: when the command contains cd, collect every target first, join it to
// the cd directory, then filter for prose targets (`cd manuscript && cat > chapter-003.md`).
function isProseCandidate(value) {
  const norm = String(value || "").replace(/\\/g, "/").replace(/^\.\//, "")
  if (/(^|\/)manuscript\//.test(norm)) return true
  if (/(^|\/)draft\.md$/i.test(norm)) return true
  return false
}

function redirectTargets(command, keepAll = false) {
  const value = String(command)
  const targets = []
  let quote = ""
  let escaped = false
  for (let index = 0; index < value.length; index++) {
    const ch = value[index]
    if (escaped) { escaped = false; continue }
    if (ch === "\\" && quote !== "'") { escaped = true; continue }
    if (quote) {
      if (ch === quote) quote = ""
      continue
    }
    if (ch === '"' || ch === "'") { quote = ch; continue }
    if (ch !== ">") continue
    let cursor = index + (value[index + 1] === ">" ? 2 : 1)
    if (value[cursor] === "|" || value[cursor] === "&") cursor++
    while (value[cursor] === " " || value[cursor] === "\t") cursor++
    const parsed = readShellWord(value, cursor)
    if (keepAll || isProseCandidate(parsed.word)) targets.push(parsed.word)
    index = Math.max(index, parsed.next - 1)
  }
  return targets
}

function writeOperands(command, args) {
  const operands = []
  const valueOptions = command === "touch"
    ? new Set(["-d", "--date", "-r", "--reference", "-t", "--time"])
    : new Set()
  let options = true
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (options && arg === "--") {
      options = false
      continue
    }
    if (options && valueOptions.has(arg)) {
      i++
      continue
    }
    if (options && [...valueOptions].some((option) => option.startsWith("--") && arg.startsWith(`${option}=`))) continue
    if (options && arg.startsWith("-") && arg !== "-") continue
    operands.push(arg)
  }
  return operands
}

function commandBasename(value) {
  const parts = String(value || "").split(/[\\/]/)
  return parts[parts.length - 1]
}

// Use "/" for directory-form targets: path.join emits backslashes on Windows,
// which would break cross-host parity comparisons.
function joinPosix(directory, name) {
  return `${String(directory).replace(/[\\/]+$/, "")}/${name}`
}

function copyLikeTargets(command, args) {
  const positionals = []
  let targetDirectory = ""
  let directoryOnly = false
  let options = true
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (options && arg === "--") {
      options = false
      continue
    }
    if (options && (arg === "-t" || arg === "--target-directory")) {
      targetDirectory = args[++i] || ""
      continue
    }
    if (options && arg.startsWith("--target-directory=")) {
      targetDirectory = arg.slice("--target-directory=".length)
      continue
    }
    if (options && command === "install" && (arg === "-d" || arg === "--directory")) {
      directoryOnly = true
      continue
    }
    if (options && arg.startsWith("-") && arg !== "-") continue
    positionals.push(arg)
  }
  if (directoryOnly || !positionals.length) return []
  if (targetDirectory) {
    return positionals.map((source) => joinPosix(targetDirectory, commandBasename(source)))
  }
  if (positionals.length < 2) return []
  const destination = positionals[positionals.length - 1]
  const normalized = destination.replace(/\\/g, "/")
  if (normalized.endsWith("/") || normalized.split("/").pop() === "manuscript") {
    return positionals.slice(0, -1).map((source) => joinPosix(destination, commandBasename(source)))
  }
  return [destination]
}

function extractProseTargets(command, depth = 0) {
  const targets = []
  const scannable = maskHeredocBodies(command)
  if (depth < 8) {
    for (const nested of commandSubstitutions(scannable)) {
      targets.push(...extractProseTargets(nested, depth + 1))
    }
  }
  // `cd book && cat > manuscript/chapter-001.md`: join relative write targets to the
  // directory active after cd; without cd, scan redirects against the session directory.
  // `>|`, `>&file`, and `&>` are redirections, not pipes; normalize them to `>`.
  const segments = shellSegments(scannable.replace(/&>/g, " >").replace(/>\|/g, ">").replace(/>&(?!\d)/g, ">"))
  const parsed = segments.map((raw) => {
    const words = shellWords(beforeShellRedirection(raw))
    const commandIndex = commandWordIndex(words)
    return { raw, name: commandBasename(words[commandIndex]), args: words.slice(commandIndex + 1) }
  })
  const hasCd = parsed.some((item) => item.name === "cd")
  if (!hasCd) targets.push(...redirectTargets(scannable))
  let cwd = ""
  const isAbsolute = (value) => /^([\\/~]|[A-Za-z]:[\\/])/.test(value)
  const underCwd = (value) => (cwd && !isAbsolute(value) ? joinPosix(cwd, value) : value)
  for (const { raw, name: commandName, args: commandArgs } of parsed) {
    // Quote-aware word splitting (same as shellWords): keep paths with spaces intact.
    if (commandName === "cd") {
      const directory = commandArgs.find((arg) => !arg.startsWith("-"))
      if (directory) cwd = isAbsolute(directory) || !cwd ? directory : joinPosix(cwd, directory)
      continue
    }
    if (hasCd) targets.push(...redirectTargets(raw, true).map(underCwd).filter(isProseCandidate))
    if (["sh", "bash", "dash", "ksh", "zsh"].includes(commandName)) {
      const nested = nestedShellCommand(commandArgs)
      if (nested) targets.push(...extractProseTargets(nested, depth + 1))
    }
    if (commandName === "tee" || commandName === "touch") {
      for (const destination of writeOperands(commandName, commandArgs).map(underCwd)) {
        if (isProseCandidate(destination)) targets.push(destination)
      }
    }
    if (commandName === "cp" || commandName === "mv" || commandName === "install") {
      for (const destination of copyLikeTargets(commandName, commandArgs).map(underCwd)) {
        if (isProseCandidate(destination)) targets.push(destination)
      }
    }
  }
  return [...new Set(targets.filter(Boolean))]
}

// apply_patch target extraction. `*** Move to:` is a child directive of an Update File
// section; the on-disk target is the destination, so it replaces that section's source
// target. Delete File sections are ignored, except a Move to inside one (moving a file
// and deleting the source) still contributes its destination.
function extractPatchTargets(patchText) {
  const targets = []
  let sourceIndex = -1
  for (const line of String(patchText).split(/\r?\n/)) {
    const file = line.match(/^\*\*\* (Add|Update|Delete) File: (.+)$/)
    if (file) {
      if (file[1] === "Delete") {
        sourceIndex = -1
        continue
      }
      targets.push(file[2].trim())
      sourceIndex = targets.length - 1
      continue
    }
    const move = line.match(/^\*\*\* Move to: (.+)$/)
    if (move) {
      const destination = move[1].trim()
      if (!destination) continue
      if (sourceIndex >= 0) targets[sourceIndex] = destination
      else targets.push(destination)
      sourceIndex = -1
    }
  }
  return targets
}

// Unexpanded shell variables: $VAR / ${VAR} / $(cmd).
const UNEXPANDED_SHELL_VAR = /\$(\{[A-Za-z_][A-Za-z0-9_]*\}|[A-Za-z_][A-Za-z0-9_]*|\()/

// Deslop skip marker: `<!-- deslop: skip -->` within the first 6 lines; matching is
// case-sensitive and requires whitespace/tabs around the colon. storyctl.js uses the same syntax.
const DESLOP_SKIP_MARKER = /<!--[ \t]*deslop[ \t]*:[ \t]*skip[ \t]*-->/
function hasDeslopSkipMarker(text) {
  return DESLOP_SKIP_MARKER.test(text.split(/\r?\n/).slice(0, 6).join("\n"))
}

// Outline "effectively empty": strip BOM and leading Markdown heading markers on each line,
// then require at least OUTLINE_MIN_CHARS non-whitespace code points. Unreadable or
// non-UTF-8 files fail open (treated as non-empty).
const OUTLINE_MIN_CHARS = 30
function outlineIsEmpty(file) {
  let text
  try {
    const bytes = fs.readFileSync(file)
    text = bytes.toString("utf8")
    if (!Buffer.from(text, "utf8").equals(bytes)) return false
  } catch {
    return false
  }
  if (text.startsWith("\uFEFF")) text = text.slice(1)
  const body = text.split("\n").map((line) => line.replace(/^[ \t]*#+/, "")).join("")
  return Array.from(body.replace(/[ \t\r\n\f\v\u3000]/g, "")).length < OUTLINE_MIN_CHARS
}

function hasShortProjectMeta(dir) {
  return fs.existsSync(path.join(dir, "setting.md")) || fs.existsSync(path.join(dir, "genre-and-outline.md"))
}

// Separate long-form and short-form hook policies in one shared core.
function classifyProseTarget(absolute) {
  if (typeof absolute !== "string" || !absolute) return null
  const base = path.basename(absolute)
  const dir = path.dirname(absolute)
  if (base === "draft.md") {
    return { kind: "short", book: dir, chapter: null }
  }
  if (path.basename(dir) === "manuscript") {
    const match = base.match(/^chapter-0*(\d+)(?:[-_].+)?\.md$/i)
    if (match) return { kind: "long", book: path.dirname(dir), chapter: match[1] }
  }
  return null
}

function classifyBookKind(book) {
  if (existingDir(path.join(book, "manuscript")) || existingDir(path.join(book, "tracking"))) return "long"
  if (
    fs.existsSync(path.join(book, "draft.md"))
    || fs.existsSync(path.join(book, "section-outline.md"))
    || fs.existsSync(path.join(book, "setting.md"))
  ) return "short"
  return "unknown"
}

const SHORT_HOOK_POLICY = Object.freeze({
  kind: "short",
  isProsePath(target) {
    return hasShortProjectMeta(target.book) || fs.existsSync(path.join(target.book, "section-outline.md"))
  },
  blockReason(root, absolute, target) {
    if (fs.existsSync(absolute)) return null
    if (fs.existsSync(path.join(root, "deconstructions", path.basename(target.book)))) return null
    if (!hasShortProjectMeta(target.book)) return null
    if (!fs.existsSync(path.join(target.book, "section-outline.md"))) {
      return `Blocked prose write: ${safeRelative(root, absolute)} is missing section-outline.md in the same folder. Finish section-outline.md through story-short-write before writing the draft.`
    }
    return null
  },
  preWriteWarnings() {
    return []
  },
  rescanHint() {
    return "Full scan: node <skill>/scripts/check-ai-patterns.js --check <draft file>"
  },
  toxicConfig: Object.freeze({
    notIsThreshold: (scale) => Math.max(6, Math.round(3 * scale)),
    checkTrailerEnding: (docWords) => docWords >= TOXIC_SHORT_TRAILER_MIN_WORDS,
    trailerPatternSource: () => TOXIC_TRAILER_PATTERN.source,
    trailerEndingFix: "Cut the end-of-chapter teaser; end on a concrete decision, action, image, or echoing line.",
    trailerSummaryFix: "Cut the closing state-summary sentence; land the ending on a concrete action, payoff image, or line instead of stamping a moral.",
    footer: (rescan) => `Short-form style review reminder (non-blocking; keep when required by emotion or pacing). ${rescan}`,
  }),
  afterWriteSectionHeader(hasHard) {
    return hasHard
      ? "[Degeneration / workflow terms / AI-tells] (hard signals: truncation/refusal/workflow-term -> rewrite that passage; AI-tells -> fix in place; address them now, do not leave them for later)"
      : "[Short-form style review reminder (non-blocking)] (keep when required by emotion, reversal, or pacing; fix the rest during polish)"
  },
  afterWriteLead(hasHard) {
    return hasHard
      ? "Light deterministic re-scan (model-independent; catches missed wrap-up). Fix by category and re-scan to clean:"
      : "Light deterministic re-scan (short-form soft reminder, non-blocking):"
  },
  extraAfterWriteFindings() {
    return []
  },
  detectGaps(book, bookName) {
    const warnings = []
    if (!fs.existsSync(path.join(book, "section-outline.md"))) {
      warnings.push(`[WARN] ${bookName}: draft exists but section-outline.md is missing; build the outline first.`)
    }
    return warnings
  },
})

const LONG_HOOK_POLICY = Object.freeze({
  kind: "long",
  isProsePath(target) {
    // settings/outline/tracking must be directories; setting.md tolerated as a file.
    return ["outline", "tracking", "settings"].some((name) => existingDir(path.join(target.book, name)))
      || fs.existsSync(path.join(target.book, "setting.md"))
  },
  blockReason(root, absolute, target) {
    if (!target.chapter) return null
    const { book, chapter } = target
    const state = path.join(book, "tracking", "_tracking-state.json")
    // A book may not have any scaffolding yet when the agent first creates
    // {book}/manuscript/chapter-NNN.md; allow importing existing prose before tracking init.
    if (fs.existsSync(path.join(root, "deconstructions", path.basename(book))) && !fs.existsSync(state)) return null
    const exists = fs.existsSync(absolute)
    const outlineDir = path.join(book, "outline")
    let found = false
    if (!exists) {
      const chapterNum = Number(chapter)
      let outlines = []
      try {
        outlines = fs.readdirSync(outlineDir).filter((file) => {
          const range = file.match(/^chapter-0*(\d+)\s*[-–—~]\s*0*(\d+)(?:[-_ ].+)?\.md$/i)
          if (range) {
            const start = Number(range[1])
            const end = Number(range[2])
            return start <= end && chapterNum >= start && chapterNum <= end
          }
          const single = file.match(/^chapter-0*(\d+)(?:[-_ ].+)?\.md$/i)
          if (single) return Number(single[1]) === chapterNum
          return false
        }).sort()
      } catch {}
      found = outlines.length > 0
      // When several outlines cover the same chapter, any non-empty one passes.
      if (found && outlines.every((file) => outlineIsEmpty(path.join(outlineDir, file)))) {
        return `Blocked prose write: chapter ${chapter} outline (${safeRelative(root, path.join(outlineDir, outlines[0]))}) is empty (fewer than ${OUTLINE_MIN_CHARS} non-heading characters). Complete the chapter outline through story-long-write (what happens, the protagonist's choice) before writing prose.`
      }
      if (!found) {
        // Shell variables such as `cat > "$PROJ/manuscript/chapter-001.md"` cannot be expanded
        // by the guard; fail closed but state the path was unresolved instead of claiming no outline.
        if (UNEXPANDED_SHELL_VAR.test(safeRelative(root, absolute)) && !fs.existsSync(book)) {
          return `Blocked prose write: the write path contains an unexpanded shell variable (${safeRelative(root, absolute)}), so the guard cannot confirm its outline. Use a literal project path such as novels/<book>/manuscript/chapter-${chapter.padStart(3, "0")}.md and write again.`
        }
        return `Blocked prose write: chapter ${chapter} is missing an outline (${safeRelative(root, outlineDir)}/chapter-${chapter.padStart(3, "0")}.md). Create the chapter outline through story-long-write before writing prose.`
      }
    }
    const checkpointIssue = trackingCheckpointIssue(book, true, exists ? null : Number(chapter) - 1)
    if (checkpointIssue) {
      return `Blocked prose write: ${safeRelative(root, book)} — ${checkpointIssue}.`
    }
    return null
  },
  preWriteWarnings(root, absolute, target) {
    if (!target.chapter) return []
    const { book, chapter } = target
    const state = path.join(book, "tracking", "_tracking-state.json")
    if (fs.existsSync(path.join(root, "deconstructions", path.basename(book))) && !fs.existsSync(state)) return []
    const exists = fs.existsSync(absolute)
    const warnings = []

    const checkpoint = inspectTrackingCheckpoint(book, true, exists ? null : Number(chapter) - 1)
    if (!checkpoint.hard) {
      for (const item of checkpoint.warnings) {
        warnings.push(`Pre-write reminder (${safeRelative(root, book)}): ${item}.`)
      }
    }

    if (!exists) {
      const prevNum = Number(chapter) - 1
      if (prevNum >= 1) {
        let prevFile = null
        try {
          const candidates = fs.readdirSync(path.dirname(absolute))
            .filter((file) => {
              const pm = file.match(/^chapter-0*(\d+)(?:[-_ ].+)?\.md$/i)
              return pm && Number(pm[1]) === prevNum && !file.includes("_draft_")
            })
            .sort()
          if (candidates.length) prevFile = path.join(path.dirname(absolute), candidates[0])
        } catch {}
        if (prevFile) {
          let prevText = null
          try { prevText = fs.readFileSync(prevFile, "utf8") } catch {}
          if (prevText !== null && !hasDeslopSkipMarker(prevText)) {
            const hits = toxicPhraseFindings(prevText, loadStyleWhitelist(prevFile), toxicRescanHint(prevFile), { mode: "long" })
              .filter((line) => /^Line \d+:/.test(line))
            if (hits.length) {
              const shown = hits.slice(0, 6)
              const more = hits.length - shown.length
              let note = `Pre-write reminder (non-blocking): the previous chapter (${path.basename(prevFile)}) has ${hits.length} possible AI-tell soft matches; review before drafting chapter ${chapter} (keep intentional lines or tighten per-chapter checks):\n${shown.join("\n")}`
              if (more > 0) note += `\n(${more} more; ${toxicRescanHint(prevFile)})`
              warnings.push(note)
            }
          }
        }
      }
    }

    return warnings
  },
  rescanHint(_absolute, target) {
    if (target && target.chapter) {
      return `Full check: node <story-long-write>/scripts/storyctl.js chapter check --project <book> --chapter ${target.chapter}`
    }
    return "Full scan: node <skill>/scripts/check-ai-patterns.js --check <prose file>"
  },
  toxicConfig: Object.freeze({
    notIsThreshold: (scale) => TOXIC_NOT_IS_MIN_HITS * scale,
    checkTrailerEnding: () => true,
    trailerPatternSource: () => TOXIC_TRAILER_PATTERN.source,
    trailerEndingFix: "Cut the end-of-chapter teaser; close on an action or image already happening.",
    trailerSummaryFix: "Cut the closing state-summary sentence; make the outline's ending land as a concrete action, image, or line.",
    footer: (rescan) => `Style soft-gate review reminder (non-blocking): prefer a natural rewrite; keep intentional lines and explain why with --ack when committing. ${rescan}`,
  }),
  afterWriteSectionHeader() {
    return "[Degeneration / workflow terms / AI-tells] (hard signals: truncation/refusal/workflow-term -> rewrite that passage; AI-tells -> fix in place; address them now, do not leave them for the next chapter)"
  },
  afterWriteLead() {
    return "Light deterministic re-scan (model-independent; catches missed wrap-up). Fix by category and re-scan to clean:"
  },
  extraAfterWriteFindings(absolute) {
    return duplicateTitleFindings(absolute)
  },
  detectGaps(book, bookName) {
    const warnings = []
    const manuscriptDir = path.join(book, "manuscript")
    const settingsDir = path.join(book, "settings")
    const trackingDir = path.join(book, "tracking")
    const outlineDir = path.join(book, "outline")

    const hasManuscriptDir = existingDir(manuscriptDir)
    const chapterCount = hasManuscriptDir ? countMarkdownFiles(manuscriptDir) : 0
    const settingCount = existingDir(settingsDir) ? countMarkdownFiles(settingsDir) : 0
    if (chapterCount > 10 && settingCount < 3) {
      warnings.push(`[WARN] ${bookName}: ${chapterCount} manuscript chapters but only ${settingCount} setting files; consider expanding the setting files.`)
    }

    const foreshadowFile = path.join(trackingDir, "foreshadowing.md")
    if (fs.existsSync(foreshadowFile) && hasAbnormalForeshadowing(foreshadowFile)) {
      warnings.push(`[WARN] ${bookName}: foreshadowing.md has expired or abnormal entries; run /story-review lean or audit foreshadowing.`)
    }

    if (hasManuscriptDir && !existingDir(outlineDir)) {
      warnings.push(`[WARN] ${bookName}: manuscript/ exists but outline/ is missing; build the outline first.`)
    }
    return warnings
  },
})

const HOOK_POLICIES = Object.freeze({
  long: LONG_HOOK_POLICY,
  short: SHORT_HOOK_POLICY,
})

function proseBlockReason(root, absolute) {
  const target = classifyProseTarget(absolute)
  return target ? HOOK_POLICIES[target.kind].blockReason(root, absolute, target) : null
}

// Pre-write soft reminders (non-blocking); never blocks Write/Edit/Bash.
function prosePreWriteWarnings(root, absolute) {
  const target = classifyProseTarget(absolute)
  return target ? HOOK_POLICIES[target.kind].preWriteWarnings(root, absolute, target) : []
}

function formatPreWriteAdvisory(warnings) {
  const unique = [...new Set((warnings || []).filter(Boolean))]
  if (!unique.length) return ""
  return `=== Pre-write prose reminder (non-blocking; review carefully) ===\n${unique.join("\n\n")}\n=== Write allowed; continue if intentional, otherwise address first ===`
}

// Terminal punctuation set aligned with the check-degeneration oracle: closing quotes/brackets
// count as endings; a line ending in a bare word is likely truncated.
const TERMINAL = new Set(Array.from(".!?…~’”\"'\])}»"))
// Soft metadata/refusal/preamble leaks scanned outside paired quotes.
const SOFT_PATTERNS = [
  [/\bAs an AI(?: language model| model| assistant| chatbot)?\b|\bI(?:'m| am) an AI(?:\s+(?:language model|assistant))?\b/i, "AI self-reference"],
  [/\bI (?:cannot|can't|can not|am unable to) (?:continue|write|generate|create|produce|complete|assist with|help with|provide)\b/i, "generation refusal"],
  [/\bI(?:'m| am) (?:sorry|afraid),? (?:but )?I (?:cannot|can't|can not|am unable)\b/i, "generation refusal"],
  [/^(?:Sure|Certainly|Of course)[!,.]?\s+(?:Here(?:'s| is)|I(?:'ll| will| can| have))\b/i, "assistant preamble"],
  [/^Here(?:'s| is) (?:the|a|your) (?:chapter|scene|story|continuation|text|version|next part)\b/i, "assistant preamble"],
  [/\bI (?:hope this helps|apologize for the (?:confusion|inconvenience))\b|\b(?:as requested|feel free to (?:ask|let me know))\b/i, "assistant closing"],
]
// Writing-workflow terms that should never leak into chapter prose (matched outside quotes),
// aligned with check-degeneration tier-1 meta patterns.
const ENG_WORD_PATTERN = /\b(?:beat\s+sheet|story\s+beats|plot\s+beats|chapter\s+outline|volume\s+outline|story\s+outline|outline\s+says|according\s+to\s+(?:the\s+)?outline|word\s+target|target\s+word\s+count|chapter\s+word\s+count|target\s+emotion|opening\s+hook|chapter\s+hook|plot\s+thread|story\s+arc|character\s+arc|character\s+sheet|pacing\s+curve|scene\s+goal|chapter\s+goal|foreshadowing\s+(?:table|list|file)|tracking\s+state|core\s+event|ending\s+hook|scene\s+(?:list|breakdown)|genre\s+(?:pack|positioning)|continuity\s+(?:constraints?|risks?)|next\s+chapter\s+commitments?|protagonist\s+goal|how\s+the\s+chapter\s+moves|cast\s+and\s+relationships|plot\s+progression|section\s+ending|paywall\s+point|deslop|story-setup|story_hook|tracking_commit|chapter[\s-]+target|this\s+chapter\s+must|do\s+not\s+reveal)\b|\boutline(?:\.md|\/|\s*:)|outline\s*:|\/story(?:-[a-z-]+)?\b/i
const HARD_PATTERNS = [
  [/\uFFFD/, "garbled text (replacement character)"],
  [/\b(?:TODO|TBD|FIXME|XXX)\b/i, "placeholder marker (TODO/TBD)"],
  [/\b(?:placeholder|insert (?:text|scene|chapter|name|details?) here|lorem ipsum|to be (?:added|written|filled))\b/i, "placeholder text"],
  [/\[(?:\.{3}|…|insert[^\]\n]{0,30}|placeholder|tbd|todo|continue|omitted|rest omitted|scene missing)[^\]\n]*\]/i, "placeholder marker"],
  [/\((?:rest|scene|text|chapter|content)?\s*(?:omitted|skipped|cut|truncated|continued|more later)[^)]{0,30}\)/i, "omitted content placeholder"],
  [/\*\*[^*\n]{2,80}\*\*/, "Markdown bold residue"],
]

const TOXIC_END_SIGNOFF = /^(?:[-—–~*_<\s]*)(?:the end|end|finished|complete|continued)[\s\-—–~*>.)]*$/i

// English author-note / engagement-bait patterns checked within the opening words,
// aligned with check-degeneration review_required patterns.
const AUTHOR_META_HEADER_PATTERNS = [
  [/\b(?:author(?:'s)?\s+note|A\/N)\s*[:—-]/i, "author note header"],
  [/\b(?:please\s+)?(?:leave|drop)\s+(?:a|us|me)?\s*(?:review|rating|stars?|kudos|comment)\b|\b(?:add|put)\s+(?:this|it)\s+(?:to your|on your)\s+(?:reading list|library|bookshelf)\b/i, "review or follow request"],
  [/\b(?:don't|do not) like (?:it|this),? (?:then )?(?:don't read|scroll on|skip it)\b|\bif you (?:don't|do not) like (?:it|this),? (?:just )?(?:skip|scroll|stop reading)\b/i, "don't-like-it note"],
  [/\b(?:trigger warning|content warning|CW|TW)\s*[:—-]/i, "content warning header"],
  [/\b(?:more chapters?(?: coming| to come)?|updates? (?:every|on) (?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?))\b/i, "update schedule note"],
  [/\b(?:sorry for (?:the )?(?:late|short|missing) (?:update|chapter)|this chapter is (?:shorter|late))\b/i, "update apology"],
  [/\b(?:this (?:is a work of fiction|story is (?:purely|entirely) fictional)|all rights reserved|copyright\s*(?:©|\(c\))?|no part of this (?:book|story) may be reproduced)\b/i, "copyright header"],
  [/\b(?:buckle up|grab a (?:snack|drink)|without further ado|let's (?:dive|get started) in)\b/i, "author preamble"],
  [/\b(?:please\s+(?:vote|support|favorite|follow|subscribe)|support (?:me|the author) on)\b/i, "support request"],
  [/\b(?:this\s+(?:story|book)\s+is\s+also\s+known\s+as|aka\s*:|follow\s+for\s+more|like\s+and\s+subscribe|patreon\.com|ko-fi\.com|buy\s+me\s+a\s+coffee|read\s+(?:the\s+)?next\s+chapter\s+on|early\s+access\s+on|exclusive\s+on)\b/i, "engagement bait"],
  [/\bdisclaimer\s*:/i, "disclaimer header"],
]
const AUTHOR_META_HEADER_MAX_WORDS = 200

function skippableLine(line) {
  return !line || line.startsWith("#") || line === "---" || /^[-—─=*·•.~…\s]+$/.test(line) || TOXIC_END_SIGNOFF.test(line)
}

// English AI-tell soft checks. Deterministic, low-false-positive patterns run as a
// light post-write net; quote spans are masked so dialogue is not flagged.
// Single quotes must be paired; inner apostrophes (don't, O'Connor) are not quote delimiters.
const TOXIC_QUOTE_SPANS = [
  /“[^”]*”/g,
  /(?<![A-Za-z0-9_])‘(?:[^’]|(?<=[A-Za-z0-9_])’(?=[A-Za-z0-9_]))*(?!(?<=[A-Za-z0-9_])’[A-Za-z0-9_])’/g,
  /"[^"]*"/g,
  /(?<![A-Za-z0-9_])'(?:[^']|(?<=[A-Za-z0-9_])'(?=[A-Za-z0-9_]))*(?!(?<=[A-Za-z0-9_])'[A-Za-z0-9_])'/g,
]
const TOXIC_QUOTE_CHARS = new Set(Array.from("“”‘’\"'"))
const TOXIC_TRAILER_WINDOW_WORDS = 60
const TOXIC_TRAILER_MAX_LINES = 8
const TOXIC_TRAILER_LINE_CAP_MIN_WORDS = 80
const TOXIC_SCALE_UNIT_WORDS = 900
const TOXIC_NOT_IS_MIN_HITS = 3
const TOXIC_CLICHE_MIN_HITS = 2
const TOXIC_TRAILER_MIN_HITS = 2
const TOXIC_SHORT_TRAILER_MIN_WORDS = 1000
const CONTRAST_LABELS = new Set([
  "not-just-but", "not-but", "not-because-but", "reverse-not-is", "negation-restatement",
  "contraction-negation-restatement", "negation-comma", "leading-not-dash",
])
const VOICE_CONTRAST_MIN_HITS = 2
const CALM_SIMILE_MIN_HITS = 2
const NEGATION_PARADE_MIN_HITS = 2
const TOXIC_SENTENCE_PATTERNS = [
  [/\bnot\s+(?:just|only|merely|simply)\s+[^.!?;—\n]{1,80}?\bbut(?:\s+also)?\b/gi, "not-just-but", "Cut the setup contrast; state the point directly."],
  [/\bnot\s+[^.!?;,:—\n]{1,60}?,\s*(?:but|rather|instead)\b/gi, "not-but", "Cut the setup contrast; state the point directly."],
  [/\bnot\s+(?:because|that)\s+[^.!?\n]{1,50},?\s+but\s+(?:because|that)\s+[^.!?\n]{1,50}/gi, "not-because-but", "Cut the setup contrast; state the point directly."],
  [/\b(?:it|he|she|they|this|that|there)\s+(?:was|is|were|are|['’]s)\s+[^.!?;,—\n]{1,60}?,\s*not\s+(?!because|for|to|that|when|what|who|how|where|whether|if|could|would|did|does)\b[^.!?;!\n]{1,60}/gi, "reverse-not-is", "Cut the negative tail; state what the subject is directly."],
  [/\b(?:it|this|that|he|she|they)\s+(?:wasn['’]t|weren['’]t|isn['’]t|aren['’]t)\s+[^.!?\n]{1,50}[.!?]\s*(?:it|this|that|he|she|they)\s+(?:was|were|is|are)\b[^.!?\n]{1,50}/gi, "contraction-negation-restatement", "Cut the negative setup; state the second clause directly."],
  [/\b(?:it|this|that|he|she|they)\s+(?:was|were|is|are)\s+not\s+[^.!?\n]{1,50}[.!?]\s*(?:it|this|that|he|she|they)\s+(?:was|were|is|are)\b[^.!?\n]{1,50}/gi, "negation-restatement", "Cut the negative setup; state the second clause directly."],
  [/\b(?:wasn['’]t|weren['’]t|isn['’]t|aren['’]t)\s+[^.!?\n]{1,50},\s*(?:it|this|that|he|she|they)\s+(?:was|were|is|are)\b[^.!?\n]{1,50}/gi, "negation-comma", "Cut the negative setup; state the second clause directly."],
  [/(?:^|[.!?]\s+)Not\s+[^.!?\n]{1,40}\s+—\s+[^.!?\n]{1,40}/gi, "leading-not-dash", "Cut the negative setup; state the second clause directly."],
  [/\b(?:voice|tone|words?|reply|answer)\b[^.!?\n]{0,30}\b(?:quiet|low|soft|calm|flat|steady|measured|barely\s+(?:above\s+)?a\s+whisper|hardly\s+audible|whisper)\b[^.!?\n]{0,30}\b(?:yet|but|still|somehow|and\s+yet)\b[^.!?\n]{0,60}/gi, "voice-contrast", "Cut the quiet-voice contrast; show the statement's weight through consequence or reaction."],
  [/\b(?:said|replied|answered|whispered|murmured|asked)\s+(?:quietly|softly|calmly|flatly|evenly|barely\s+above\s+a\s+whisper)\b[^.!?\n]{0,20}\b(?:yet|but|still|and\s+yet)\b[^.!?\n]{0,60}/gi, "voice-contrast", "Cut the quiet-voice contrast; show the statement's weight through consequence or reaction."],
  [/\b(?:calm(?:ly)?|flat(?:ly)?|even(?:ly)?|mild(?:ly)?|matter-of-fact(?:ly)?|nonchalant(?:ly)?|detached(?:ly)?)\b[^.!?\n]{0,25}(?:,\s*|\s+)(?:as\s+if|as\s+though)\b[^.!?\n]{2,80}/gi, "calm-simile", "Cut the calm-simile framing; state the line or concrete reaction directly."],
  [/\b(?:voice|tone|words?)\b[^.!?\n]{0,15}\b(?:calm|flat|even|level|mild|detached)\b[^.!?\n]{0,15}(?:as\s+if|as\s+though)\b[^.!?\n]{2,80}/gi, "calm-simile", "Cut the calm-simile framing; state the line or concrete reaction directly."],
  [/\bno\s+(?:more\s+)?[^,.;!?—\n]{1,30},\s*no\s+(?:more\s+)?[^,.;!?—\n]{1,30},\s*no\s+/gi, "negation-parade", "Cut the negation list to one concrete present detail."],
  [/\b(?:not|never|no)\s+[^,.;!?—\n]{1,40},\s*(?:and\s+|nor\s+|or\s+)?(?:not|never|no)\s+[^,.;!?—\n]{1,40}/gi, "negation-parade", "Cut the negation list to one concrete present detail."],
  [/\b(?:a\s+(?:testament|monument|tribute)\s+to|a\s+(?:symphony|tapestry|kaleidoscope|mosaic|whirlwind|dance)\s+of|a\s+delicate\s+balance|unspoken\s+truths?|palpable\s+(?:tension|silence)|sent\s+(?:a\s+)?shivers?\s+down|(?:a\s+)?shivers?\s+ran\s+down|breath\s+(?:hitched|caught)|heart\s+(?:skipped\s+a\s+beat|pounded\s+against)|let\s+out\s+a\s+breath\s+(?:he|she|they)\s+didn['’]?t\s+know|couldn['’]?t\s+help\s+but|only\s+time\s+will\s+tell|butterflies\s+in\s+(?:his|her|their)\s+stomach|a\s+chill\s+ran\s+down|the\s+air\s+was\s+(?:thick|electric|heavy)\s+with)\b/gi, "ai-cliche", "Replace the stock phrase with a concrete, story-specific image or action."],
]
const TOXIC_TRAILER_PATTERN = /\b(?:little\s+did\s+(?:she|he|they|we|i|anyone)\s+(?:know|realize|understand)|(?:she|he|they)\s+(?:had|would\s+have)\s+no\s+idea\s+(?:that|what|how)|what\s+(?:none\s+of\s+them|no\s+one|she|he)\s+(?:knew|realized)\s+(?:was|that)|(?:if\s+only\s+)?(?:she|he|they)\s+(?:had|would)\s+known\s+(?:that|what)|none\s+of\s+them\s+(?:knew|realized)\s+(?:that|what)|no\s+one\s+(?:knew|saw\s+it\s+coming)|nobody\s+knew|it\s+was\s+only\s+the\s+beginning|this\s+was\s+(?:just|only)\s+the\s+(?:beginning|start)|(?:something|a\s+storm|a\s+shadow)\s+was\s+coming|everything\s+was\s+about\s+to\s+change)\b/
const TOXIC_TRAILER_SUMMARY_PATTERN = /\b(?:in\s+that\s+moment,?\s+(?:everything|nothing)\s+(?:changed|was\s+different|was\s+never\s+the\s+same)|everything\s+(?:was\s+about\s+to\s+change|changed\s+in\s+that\s+moment|would\s+never\s+be\s+the\s+same|changed\s+forever)|from\s+that\s+day\s+on,?\s+(?:nothing|everything)\s+(?:was\s+(?:ever\s+)?the\s+same|changed)|it\s+was\s+the\s+beginning\s+of\s+a\s+(?:new\s+chapter|new\s+life)|(?:a\s+)?(?:new\s+chapter|new\s+beginning|new\s+life)\s+(?:had\s+)?(?:begun|began|started|dawned|unfolded)|the\s+rest,?\s+(?:as\s+they\s+say,?\s+)?was\s+history|it\s+was\s+only\s+later\s+that\s+(?:he|she|they)\s+realized|(?:he|she|they)\s+knew,?\s+(?:then|in\s+that\s+moment),?\s+that\s+(?:nothing|everything)|(?:that|this)\s+(?:was|is)\s+the\s+(?:beginning|end)\s+of\s+something)\b/

// Mask quoted spans with "?" so quote contents cannot trigger cross-rule matches.
function maskQuotedSpans(line) {
  let out = line
  for (const spans of TOXIC_QUOTE_SPANS) out = out.replace(spans, (m) => "?".repeat(m.length))
  return out
}

function stripQuotedSpans(line) {
  let out = line
  for (const spans of TOXIC_QUOTE_SPANS) out = out.replace(spans, "")
  return out
}

function countWords(value) {
  const matches = String(value || "").match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)
  return matches ? matches.length : 0
}

function matchToxicSentences(line) {
  const candidates = []
  for (let order = 0; order < TOXIC_SENTENCE_PATTERNS.length; order += 1) {
    const [regex, label, fix] = TOXIC_SENTENCE_PATTERNS[order]
    regex.lastIndex = 0
    let match
    while ((match = regex.exec(line)) !== null) {
      const cpStart = Array.from(line.slice(0, match.index)).length
      const cpEnd = cpStart + Array.from(match[0]).length
      candidates.push([cpStart, cpEnd, order, label, fix, match[0]])
    }
  }
  candidates.sort((a, b) => a[0] - b[0] || a[2] - b[2])
  const accepted = []
  for (const item of candidates) {
    if (accepted.some((prev) => item[0] < prev[1] && item[1] > prev[0])) continue
    accepted.push(item)
  }
  return accepted.map(([, , , label, fix, text]) => [label, fix, text])
}

function codePointSlice(value, start, end) {
  return Array.from(value).slice(start, end).join("")
}

// Book-local only: never inherit an unrelated workspace or another book's choices.
function loadStyleWhitelist(file) {
  const parent = path.dirname(path.resolve(file));
  const book = path.basename(parent) === "manuscript" ? path.dirname(parent) : parent;
  try {
    return fs.readFileSync(path.join(book, ".deslop-whitelist"), "utf8")
      .split(/\r?\n/).map(line => line.trim())
      .filter(line => line && !line.startsWith("#"))
      .sort((a, b) => b.length - a.length);
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

function styleSpans(text, whitelist) {
  if (!Array.isArray(whitelist) && !(whitelist instanceof Set)) return [];
  const spans = [];
  for (const literal of whitelist) {
    if (typeof literal !== "string" || !literal) continue;
    for (let at = text.indexOf(literal); at !== -1; at = text.indexOf(literal, at + 1)) {
      spans.push([at, at + literal.length]);
    }
  }
  return spans;
}

function maskStyleText(text, whitelist) {
  const chars = text.split("");
  for (const [start, end] of styleSpans(text, whitelist)) {
    chars.fill("?", start, end);
  }
  return chars.join("");
}

function toxicRescanHint(absolute) {
  const target = classifyProseTarget(absolute)
  return target
    ? HOOK_POLICIES[target.kind].rescanHint(absolute, target)
    : SHORT_HOOK_POLICY.rescanHint()
}

// HTML comments (including `<!-- deslop: skip -->` and author notes) are metadata, not prose:
// replace comment spans with equal-length spaces (across lines; an unclosed `<!--` only blanks
// those four characters and the rest stays prose).
function maskHtmlCommentLines(lines) {
  const unclosed = new Set()
  for (;;) {
    const out = []
    let open = false
    let openedAt = null
    lines.forEach((line, index) => {
      let text = ""
      let cursor = 0
      while (cursor < line.length) {
        if (open) {
          const close = line.indexOf("-->", cursor)
          const end = close === -1 ? line.length : close + 3
          text += " ".repeat(Array.from(line.slice(cursor, end)).length)
          cursor = end
          if (close !== -1) open = false
          continue
        }
        const start = line.indexOf("<!--", cursor)
        if (start === -1) {
          text += line.slice(cursor)
          break
        }
        text += line.slice(cursor, start) + "    "
        cursor = start + 4
        const key = `${index}:${start}`
        if (unclosed.has(key)) continue
        open = true
        openedAt = key
      }
      out.push(text)
    })
    if (!(open && openedAt !== null)) return out
    unclosed.add(openedAt)
  }
}

function stripZeroWidth(text) {
  return String(text || "").replace(/[\u200B-\u200D\uFEFF]/g, "")
}

function toxicPhraseFindings(text, whitelist = [], rescan = toxicRescanHint(""), options = {}) {
  const mode = options && options.mode === "short" ? "short" : "long"
  const toxicCfg = HOOK_POLICIES[mode].toxicConfig
  const findings = []
  const content = []
  let docWords = 0
  maskHtmlCommentLines(stripZeroWidth(text).split("\n")).forEach((raw, index) => {
    const line = raw.trim()
    if (skippableLine(line)) return
    const maskedStyle = maskStyleText(line, whitelist)
    docWords += countWords(maskedStyle)
    const masked = maskQuotedSpans(maskedStyle)
    // Inner apostrophes (don't, O'Neil) are not quote delimiters; any other residual quote
    // marks an unclosed or cross-line quote, so skip the line to avoid false hits.
    const withoutApostrophes = masked.replace(/(?<=[A-Za-z0-9_])['\u2019](?=[A-Za-z0-9_])/g, "")
    for (const ch of withoutApostrophes) {
      if (TOXIC_QUOTE_CHARS.has(ch)) return
    }
    content.push([index + 1, masked])
  })
  const scale = Math.max(1, Math.floor((docWords + Math.floor(TOXIC_SCALE_UNIT_WORDS / 2)) / TOXIC_SCALE_UNIT_WORDS))
  const contrastThreshold = toxicCfg.notIsThreshold(scale)
  const sentenceHits = []
  const counts = new Map()
  for (const [lineNo, masked] of content) {
    const lineHits = matchToxicSentences(masked)
    for (const [label, fix, matched] of lineHits) {
      sentenceHits.push([lineNo, label, fix, matched])
      counts.set(label, (counts.get(label) || 0) + 1)
    }
  }
  let contrastCombined = 0
  for (const label of CONTRAST_LABELS) contrastCombined += counts.get(label) || 0
  for (const [lineNo, label, fix, matched] of sentenceHits) {
    if (CONTRAST_LABELS.has(label) && contrastCombined < contrastThreshold) continue
    if (label === "voice-contrast" && (counts.get(label) || 0) < VOICE_CONTRAST_MIN_HITS * scale) continue
    if (label === "calm-simile" && (counts.get(label) || 0) < CALM_SIMILE_MIN_HITS * scale) continue
    if (label === "negation-parade" && (counts.get(label) || 0) < NEGATION_PARADE_MIN_HITS * scale) continue
    if (label === "ai-cliche" && (counts.get(label) || 0) < TOXIC_CLICHE_MIN_HITS * scale) continue
    findings.push(`Line ${lineNo}: AI-tell [${label}]: "${codePointSlice(matched, 0, 60)}" — ${fix}`)
  }
  // Trailer checks scan the ending window (last 8 lines / 60 words; shortened when the
  // document has at least 80 words). Short-form mode skips trailer-ending until 1,000 words.
  const maxWindowLines = docWords >= TOXIC_TRAILER_LINE_CAP_MIN_WORDS ? TOXIC_TRAILER_MAX_LINES : Infinity
  let accWords = 0
  let linesTaken = 0
  let cut = content.length
  while (cut > 0 && accWords < TOXIC_TRAILER_WINDOW_WORDS && linesTaken < maxWindowLines) {
    cut -= 1
    linesTaken += 1
    accWords += countWords(content[cut][1])
  }
  const checkTrailerEnding = toxicCfg.checkTrailerEnding(docWords)
  const trailerRe = new RegExp(toxicCfg.trailerPatternSource(), "gi")
  const summaryRe = new RegExp(TOXIC_TRAILER_SUMMARY_PATTERN.source, "gi")
  const windowRows = []
  let totalTrailers = 0
  for (let i = cut; i < content.length; i++) {
    const [lineNo, masked] = content[i]
    const trailers = []
    const summaries = []
    let match
    if (checkTrailerEnding) {
      trailerRe.lastIndex = 0
      while ((match = trailerRe.exec(masked)) !== null) trailers.push(match[0])
    }
    summaryRe.lastIndex = 0
    while ((match = summaryRe.exec(masked)) !== null) summaries.push(match[0])
    totalTrailers += trailers.length
    windowRows.push([lineNo, trailers, summaries])
  }
  for (const [lineNo, trailers, summaries] of windowRows) {
    if (totalTrailers >= TOXIC_TRAILER_MIN_HITS) {
      for (const hit of trailers) {
        findings.push(`Line ${lineNo}: AI-tell [trailer-ending]: "${codePointSlice(hit, 0, 40)}" — ${toxicCfg.trailerEndingFix}`)
      }
    }
    for (const hit of summaries) {
      findings.push(`Line ${lineNo}: AI-tell [trailer-summary]: "${codePointSlice(hit, 0, 40)}" — ${toxicCfg.trailerSummaryFix}`)
    }
  }
  if (findings.length) {
    findings.push(toxicCfg.footer(rescan))
  }
  return findings
}

function proseDegenerationFindings(text) {
  const findings = []
  const content = []
  maskHtmlCommentLines(stripZeroWidth(text).split("\n")).forEach((raw, index) => {
    const line = raw.trim()
    if (skippableLine(line)) return
    const lineNo = index + 1
    content.push([lineNo, line])
    let hit = false
    // Only paired quotes/panels are exempt; narration outside quotes is still checked.
    const outsideQuotes = maskQuotedSpans(line)
    for (const [regex, label] of SOFT_PATTERNS) {
      const match = outsideQuotes.match(regex)
      if (match) {
        findings.push(`Line ${lineNo}: metadata leak (${label}): "${codePointSlice(match[0], 0, 60)}"`)
        hit = true
        break
      }
    }
    if (hit) return
    const engMatch = outsideQuotes.match(ENG_WORD_PATTERN)
    if (engMatch) {
      findings.push(`Line ${lineNo}: workflow/meta term leaked: "${codePointSlice(engMatch[0], 0, 60)}"`)
      return
    }
    for (const [regex, label] of HARD_PATTERNS) {
      const match = line.match(regex)
      if (match) {
        findings.push(`Line ${lineNo}: ${label}: "${codePointSlice(match[0], 0, 60)}"`)
        break
      }
    }
  })
  for (let i = 1; i < content.length; i++) {
    const previous = content[i - 1][1]
    const [lineNo, current] = content[i]
    const narration = stripQuotedSpans(current).trim()
    if (previous === current && (countWords(narration) >= 4 || Array.from(narration).length >= 24)) {
      const characters = Array.from(current)
      findings.push(`Line ${lineNo}: repeated line: identical to the previous line "${characters.slice(0, 20).join("")}"`)
    }
  }
  if (content.length) {
    const [lineNo, last] = content[content.length - 1]
    if (!TERMINAL.has(Array.from(last).pop())) findings.push(`Line ${lineNo}: possible truncation: ending "...${codePointSlice(last, -12)}" does not end with punctuation`)
  }
  return findings
}

// Flag only 2+ consecutive blank lines. Single blank lines between English prose
// paragraphs are normal formatting and never flagged.
function proseBlankLineFindings(text) {
  const lines = stripZeroWidth(text).replace(/\r\n?/g, "\n").split("\n")
  let firstNonEmpty = -1
  let lastNonEmpty = -1
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== "") {
      if (firstNonEmpty === -1) firstNonEmpty = i
      lastNonEmpty = i
    }
  }
  if (firstNonEmpty === -1 || firstNonEmpty === lastNonEmpty) return []

  let inFence = false
  let inComment = false
  let runLen = 0
  let runStart = -1
  let multiRunCount = 0
  let firstMultiLine = null

  const flushRun = () => {
    if (runLen >= 2) {
      multiRunCount += 1
      if (firstMultiLine === null) firstMultiLine = runStart + 1
    }
    runLen = 0
    runStart = -1
  }

  for (let i = firstNonEmpty; i <= lastNonEmpty; i++) {
    const trimmed = lines[i].trim()
    if (/^(?:`{3,}|~{3,})/.test(trimmed)) {
      flushRun()
      inFence = !inFence
      continue
    }
    if (inFence) continue
    if (inComment) {
      if (trimmed.includes("-->")) inComment = false
      continue
    }
    if (trimmed.startsWith("<!--") && !trimmed.includes("-->")) {
      flushRun()
      inComment = true
      continue
    }
    if (trimmed === "") {
      if (runLen === 0) runStart = i
      runLen += 1
    } else {
      flushRun()
    }
  }

  const findings = []
  if (multiRunCount > 0) {
    findings.push(
      `Line ${firstMultiLine}: consecutive blank lines [blank-lines]: found ${multiRunCount} run(s) of 2+ blank lines — trim the extra blank lines; single blank lines between paragraphs are fine.`
    )
  }
  return findings
}

function proseSoftDegenerationFindings(text) {
  const findings = []
  let scannedWords = 0
  maskHtmlCommentLines(stripZeroWidth(text).split("\n")).forEach((raw, index) => {
    const line = raw.trim()
    if (skippableLine(line)) return
    const lineNo = index + 1
    if (scannedWords < AUTHOR_META_HEADER_MAX_WORDS) {
      for (const [regex, label] of AUTHOR_META_HEADER_PATTERNS) {
        const headerMatch = line.match(regex)
        if (headerMatch) {
          findings.push(`Line ${lineNo}: opening author/meta note [author-meta-header] (${label}): "${codePointSlice(headerMatch[0], 0, 60)}" — the first ${AUTHOR_META_HEADER_MAX_WORDS} words of prose should not contain author notes or engagement bait.`)
          break
        }
      }
    }
    scannedWords += countWords(line)
  })
  findings.push(...proseBlankLineFindings(text))
  return findings
}

function proseNetFindings(text, whitelist = [], rescan = toxicRescanHint(""), options = {}) {
  const findings = proseDegenerationFindings(text)
  findings.push(...proseSoftDegenerationFindings(text))
  // The `<!-- deslop: skip -->` exemption skips AI-tell prompts; other nets still run.
  if (!hasDeslopSkipMarker(text)) {
    findings.push(...toxicPhraseFindings(text, whitelist, rescan, options))
  }
  return findings
}

function hasHardProseFindings(_root, absolute) {
  if (!fs.existsSync(absolute) || !isProsePath(absolute)) return false
  try {
    if (fs.statSync(absolute).size < 200) return true
    const text = fs.readFileSync(absolute, "utf8")
    return proseDegenerationFindings(text).length > 0
  } catch {
    return false
  }
}

function isProsePath(absolute) {
  const target = classifyProseTarget(absolute)
  return target ? HOOK_POLICIES[target.kind].isProsePath(target) : false
}

function duplicateTitleFindings(absolute) {
  const manuscriptDir = path.dirname(absolute)
  if (path.basename(manuscriptDir) !== "manuscript") return []
  const titles = new Map()
  try {
    for (const file of fs.readdirSync(manuscriptDir)) {
      const match = file.replace(/\.md$/i, "").match(/^chapter-0*\d+[_\- ]+(.+)$/i)
      if (!match) continue
      const title = match[1].trim()
      if (title) titles.set(title, [...(titles.get(title) || []), file])
    }
  } catch {}
  const findings = []
  for (const [title, files] of titles.entries()) {
    if (files.length > 1) findings.push(`${files.length} chapters share the title "${title}" (${files.join(", ").slice(0, 60)}); consider renaming.`)
  }
  return findings
}

function proseAfterWrite(root, absolute) {
  if (typeof absolute !== "string" || !absolute) return ""
  const safeRoot = typeof root === "string" ? root : ""
  const target = classifyProseTarget(absolute)
  if (!target || !fs.existsSync(absolute)) return ""
  const policy = HOOK_POLICIES[target.kind]
  if (!policy.isProsePath(target)) return ""
  const findings = []
  let hasHard = false
  try {
    const bytes = fs.statSync(absolute).size
    if (bytes < 200) {
      hasHard = true
      findings.push(`[write] Prose file is only ${bytes} bytes; likely unfinished or write failed (quota/timeout?) — verify and finish the file.`)
    }
    const text = fs.readFileSync(absolute, "utf8")
    const hard = proseDegenerationFindings(text)
    if (hard.length) hasHard = true
    const net = proseNetFindings(text, loadStyleWhitelist(absolute), policy.rescanHint(absolute, target), {
      mode: policy.kind,
    })
    if (net.length) {
      findings.push(policy.afterWriteSectionHeader(hasHard))
      findings.push(...net)
    }
  } catch {
    return ""
  }
  findings.push(...policy.extraAfterWriteFindings(absolute))
  if (!findings.length) return ""
  return `=== Prose fallback check (${safeRelative(safeRoot, absolute)}) ===\n${policy.afterWriteLead(hasHard)}\n${findings.join("\n")}`
}

// Linear hand-written tokenizer: avoids ambiguous regex alternation that can backtrack
// catastrophically on commands with unbalanced quotes. Quotes are stripped; ASCII
// whitespace splits words; U+3000 is not a shell separator. Backslashes are kept so
// resolveTarget can treat them as Windows path separators.
function shellWords(segment) {
  const words = []
  let current = ""
  let started = false
  let quote = ""
  let escaped = false
  for (const ch of String(segment)) {
    if (escaped) {
      current += ch
      escaped = false
      started = true
      continue
    }
    if (ch === "\\" && quote !== "'") {
      current += ch
      escaped = true
      started = true
      continue
    }
    if (quote) {
      if (ch === quote) quote = ""
      else current += ch
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      started = true
      continue
    }
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      if (started) words.push(current)
      current = ""
      started = false
      continue
    }
    started = true
    current += ch
  }
  if (started) words.push(current)
  return words
}

function shellSegments(command) {
  const segments = []
  let current = ""
  let quote = ""
  let escaped = false
  for (const ch of String(command)) {
    if (escaped) {
      current += ch
      escaped = false
      continue
    }
    if (ch === "\\" && quote !== "'") {
      current += ch
      escaped = true
      continue
    }
    if (quote) {
      current += ch
      if (ch === quote) quote = ""
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      current += ch
      continue
    }
    if (ch === ";" || ch === "&" || ch === "|" || ch === "\n") {
      if (current) segments.push(current)
      current = ""
      continue
    }
    current += ch
  }
  if (current) segments.push(current)
  return segments
}

function beforeShellRedirection(segment) {
  let current = ""
  let quote = ""
  let escaped = false
  for (const ch of String(segment)) {
    if (escaped) {
      current += ch
      escaped = false
      continue
    }
    if (ch === "\\" && quote !== "'") {
      current += ch
      escaped = true
      continue
    }
    if (quote) {
      current += ch
      if (ch === quote) quote = ""
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      current += ch
      continue
    }
    if (ch === "<" || ch === ">") {
      return current.replace(/\d+$/, "")
    }
    current += ch
  }
  return current
}

function isGitCommitCommand(command) {
  const valueOptions = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path", "--super-prefix", "--config-env"])
  // Flatten subshell/brace grouping to spaces so `(git commit)` / `{ git commit; }` expose
  // the git verb; split on separators; skip leading shell wrappers and control words
  // (then/do/else/elif) so a commit inside if/for/while is detected consistently across hosts.
  for (const rawSegment of String(command).replace(/\r/g, "").replace(/[(){}]/g, " ").split(/[;&|\n]+/)) {
    const words = shellWords(rawSegment)
    let i = 0
    while (i < words.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i]) || ["command", "noglob", "then", "do", "else", "elif"].includes(words[i]))) i++
    if (words[i] === "env") {
      i++
      while (i < words.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i]) || ["-i", "--ignore-environment"].includes(words[i]))) i++
    }
    if (words[i] !== "git") continue
    i++
    while (i < words.length) {
      const token = words[i]
      if (token === "commit") return true
      if (valueOptions.has(token)) { i += 2; continue }
      if ([...valueOptions].some((option) => option.startsWith("--") && token.startsWith(`${option}=`))) { i++; continue }
      if (token.startsWith("-")) { i++; continue }
      break
    }
  }
  return false
}

// Project-level flat settings files that are not character sheets.
const SETTING_NON_CHARACTER_FILES = new Set(["relationships.md", "genre-positioning.md", "synopsis.md", "style.md"])

// Only check character sheets. Character sheets live in settings/characters/;
// all other settings subdirectories (world/, factions/, timeline/, etc.) are skipped.
// Flat files directly under settings/ are treated as character sheets unless they are
// known project-level files.
function isCharacterSheetPath(relative) {
  const segments = relative.split("/")
  const last = segments.length - 1
  for (let i = 0; i + 1 < last; i++) {
    if (segments[i] === "settings" && segments[i + 1] === "characters") return true
  }
  for (let i = 0; i + 1 < last; i++) {
    if (segments[i] === "settings") return false
  }
  return last >= 1 && segments[last - 1] === "settings" && !SETTING_NON_CHARACTER_FILES.has(segments[last].toLowerCase())
}

function stagedMarkdownWarnings(root) {
  let output
  try {
    output = spawnSync("git", ["-C", root, "-c", "core.quotepath=false", "diff", "--cached", "--relative", "--name-only", "--diff-filter=ACM", "-z", "--", "."], {
      encoding: "buffer",
      stdio: ["ignore", "pipe", "ignore"],
      // Windows: without this, git flashes a console window every time the hook runs.
      windowsHide: true,
    })
    if (output.status !== 0 || !output.stdout) return ""
  } catch {
    return ""
  }

  const warnings = []
  for (const relative of output.stdout.toString("utf8").split("\0").filter(Boolean)) {
    if (!relative.endsWith(".md")) continue
    const full = path.join(root, relative)
    let text = ""
    try { text = fs.readFileSync(full, "utf8") } catch { continue }
    const normalized = relative.replace(/\\/g, "/")
    const isProse = normalized === "draft.md"
      || normalized.endsWith("/draft.md")
      || /(^|\/)manuscript\//.test(normalized)
    if (isProse) {
      const hits = []
      text.split(/\r?\n/).forEach((line, index) => {
        if (/\b(?:height|weight|age)\s*[:=]\s*\d+/i.test(line)) hits.push(`${index + 1}:${line}`)
      })
      if (hits.length) warnings.push(`⚠ ${relative}: prose hard-codes character attributes; reference the setting file instead:\n${hits.join("\n")}`)
    }
    if (isCharacterSheetPath(relative) && !/^\s*(?:---\s*$)?\s*name\s*:\s*\S/im.test(text)) {
      warnings.push(`⚠ ${relative}: setting file is missing the required name field.`)
    }
  }
  return warnings.length ? `=== Story Commit Warnings (advisory only) ===\n${warnings.join("\n")}\n=== End Warnings ===` : ""
}

// Keep in sync with tracking_commit.js foreshadow status enums (lowercase values).
const FORESHADOW_NORMAL_STATUSES = new Set(["planted", "paid_off", "abandoned"])
const FORESHADOW_WARN_STATUSES = new Set(["expired"])

function countMarkdownFiles(dir) {
  let count = 0
  function walk(base) {
    let entries = []
    try { entries = fs.readdirSync(base, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const full = path.join(base, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile() && entry.name.endsWith(".md")) count += 1
    }
  }
  walk(dir)
  return count
}

function analysisIncomplete(progressFile) {
  let text = ""
  try { text = fs.readFileSync(progressFile, "utf8") } catch { return true }
  const trimmed = text.trim()
  if (trimmed.startsWith("{")) {
    try {
      const doc = JSON.parse(trimmed)
      const status = String(doc.status || doc.final_status || doc.state || "").toLowerCase()
      return status !== "completed" && status !== "completed_with_errors"
    } catch {
      return true
    }
  }
  const match = text.match(/(?:Final\s+status|Final\s+state|Status)\s*:\s*([A-Za-z_]+)/i)
  if (!match) return true
  return match[1].toLowerCase() !== "completed" && match[1].toLowerCase() !== "completed_with_errors"
}

function discoverIncompleteAnalyses(root) {
  const libDir = path.join(root, "deconstructions")
  if (!existingDir(libDir)) return []
  const results = []
  function walk(base) {
    let entries = []
    try { entries = fs.readdirSync(base, { withFileTypes: true }) } catch { return }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    for (const entry of entries) {
      const full = path.join(base, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile() && (entry.name === "_progress.md" || entry.name === "_meta.json")) {
        const sibling = entry.name === "_progress.md" ? path.join(base, "_meta.json") : path.join(base, "_progress.md")
        if (entry.name === "_meta.json" && fs.existsSync(sibling)) continue
        if (analysisIncomplete(full)) results.push(full)
      }
    }
  }
  walk(libDir)
  return results
}

function hasAbnormalForeshadowing(foreshadowFile) {
  let text = ""
  try { text = fs.readFileSync(foreshadowFile, "utf8") } catch { return false }
  let statusCol = 5
  for (const rawLine of text.split(/\r?\n/)) {
    if (!rawLine.startsWith("|")) continue
    if (/^\|[-:\s|]+$/.test(rawLine)) continue
    const cols = rawLine.split("|")
    const cells = cols.map((cell) => cell.trim())
    const statusHeader = cells.findIndex((cell) => /^status$/i.test(cell))
    if (statusHeader > 0 && /^ID$/i.test(cells[1] || "")) {
      statusCol = statusHeader
      continue
    }
    // awk -F'|' $6 maps to split('|')[5] (index 0 is the empty string before the leading '|').
    const status = String(cols[statusCol] || "").replace(/^[\s\u3000]+|[\s\u3000]+$/g, "").toLowerCase()
    if (!status || status === "status" || /^status\{/.test(status)) continue
    if (FORESHADOW_WARN_STATUSES.has(status) || !FORESHADOW_NORMAL_STATUSES.has(status)) return true
  }
  return false
}

function detectStoryGaps(root) {
  const books = discoverAllBooks(root)
  if (!books.length) return ""
  const blocks = []
  for (const book of books) {
    const bookName = path.basename(book)
    const kind = classifyBookKind(book)
    const warnings = HOOK_POLICIES[kind] ? HOOK_POLICIES[kind].detectGaps(book, bookName) : []
    if (warnings.length) {
      blocks.push(`Check: ${bookName}\n${warnings.join("\n")}`)
    }
  }

  for (const progressFile of discoverIncompleteAnalyses(root)) {
    blocks.push(`[WARN] Incomplete analysis: ${safeRelative(root, progressFile)}. Run /story-long-analyze or /story-short-analyze to continue.`)
  }
  blocks.push(...continuityFindings(root))
  if (!blocks.length) return ""
  return `=== Writing Gap Check ===\n${blocks.join("\n")}\n`
}

function isPathInside(root, candidate, pathApi = path) {
  const relation = pathApi.relative(root, candidate)
  return relation === "" || (
    !pathApi.isAbsolute(relation)
    && relation !== ".."
    && !relation.startsWith(`..${pathApi.sep}`)
  )
}

function readHookJsonInput() {
  if (process.stdin.isTTY) return {}
  try {
    const raw = fs.readFileSync(0, "utf8")
    if (raw.trim()) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed
    }
  } catch {}
  return {}
}

function hookContextEnvelope(event, text) {
  return {
    hookSpecificOutput: {
      hookEventName: event,
      additionalContext: text,
    },
  }
}

function gitNullList(root, args) {
  try {
    const result = spawnSync("git", ["-C", root, "-c", "core.quotepath=false", ...args], {
      encoding: "buffer",
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    })
    if (result.status !== 0 || !result.stdout) return null
    return result.stdout.toString("utf8").split("\0").filter(Boolean)
  } catch {
    return null
  }
}

function resolveProjectRoot({ envVars = [], hooksDir = "", dotDir = "", inputCwd = "", realpath = false } = {}) {
  for (const name of envVars) {
    const candidate = existingDir(process.env[name])
    if (candidate) return candidate
  }
  if (hooksDir && dotDir) {
    try {
      const resolvedHooks = path.resolve(hooksDir)
      if (path.basename(resolvedHooks) === "hooks" && path.basename(path.dirname(resolvedHooks)) === dotDir) {
        const root = path.dirname(path.dirname(resolvedHooks))
        if (!realpath) return root
        if (fs.existsSync(root) && fs.statSync(root).isDirectory()) return fs.realpathSync(root)
      }
    } catch {}
  }
  const cwd = existingDir(inputCwd) || process.cwd()
  try {
    const result = spawnSync("git", ["rev-parse", "--show-toplevel"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    })
    if (result.status === 0 && result.stdout.trim()) {
      if (!realpath) return path.resolve(result.stdout.trim())
      const gitRoot = existingDir(result.stdout.trim())
      if (gitRoot) return gitRoot
    }
  } catch {}
  return realpath ? (existingDir(cwd) || path.resolve(cwd)) : path.resolve(cwd)
}

function sessionStartMessages(root, { host, setupCommand, missingTargetMsg, wrongTargetMsg, bookContextMsg, bookProjectMsg }) {
  const messages = []
  const sentinel = readSentinel(root)
  if (sentinel !== null) {
    const versionNotice = agentsVersionNotice(root, { sentinel, setupCommand })
    if (versionNotice) messages.push(versionNotice)
    const targetCli = sentinel.target_cli || ""
    if (!targetCli) {
      messages.push(missingTargetMsg)
    } else if (!targetCli.split(",").map((item) => item.trim()).includes(host)) {
      messages.push(wrongTargetMsg)
    }
  }
  const book = discoverActiveBook(root)
  if (book) {
    const context = path.join(book, "tracking", "context.md")
    const bookRel = safeRelative(root, book)
    if (fs.existsSync(context)) messages.push(bookContextMsg(bookRel, safeRelative(root, context)))
    else messages.push(bookProjectMsg(bookRel))
  }
  messages.push(...continuityFindings(root))
  return messages
}

function evaluatePreToolProse(root, targets) {
  const warnings = []
  for (const target of targets) {
    const reason = proseBlockReason(root, target)
    if (reason) return { blocked: reason, warnings: [] }
    warnings.push(...prosePreWriteWarnings(root, target))
  }
  return { blocked: "", warnings, advisory: formatPreWriteAdvisory(warnings) }
}

module.exports = {
  CURRENT_AGENTS_VERSION,
  readSentinel,
  agentsVersionNotice,
  existingDir,
  safeRelative,
  resolveTarget,
  isPathInside,
  readHookJsonInput,
  hookContextEnvelope,
  gitNullList,
  resolveProjectRoot,
  sessionStartMessages,
  evaluatePreToolProse,
  firstLine,
  findFirst,
  discoverActiveBook,
  discoverAllBooks,
  inspectTrackingCheckpoint,
  trackingCheckpointIssue,
  continuityFindings,
  extractProseTargets,
  extractPatchTargets,
  proseBlockReason,
  prosePreWriteWarnings,
  formatPreWriteAdvisory,
  isProsePath,
  duplicateTitleFindings,
  proseAfterWrite,
  hasHardProseFindings,
  shellWords,
  isGitCommitCommand,
  isCharacterSheetPath,
  stagedMarkdownWarnings,
  FORESHADOW_NORMAL_STATUSES,
  FORESHADOW_WARN_STATUSES,
  DESLOP_SKIP_MARKER,
  analysisIncomplete,
  discoverIncompleteAnalyses,
  detectStoryGaps,
  TERMINAL,
  SOFT_PATTERNS,
  HARD_PATTERNS,
  skippableLine,
  proseDegenerationFindings,
  proseBlankLineFindings,
  proseSoftDegenerationFindings,
  proseNetFindings,
  maskQuotedSpans,
  toxicPhraseFindings,
  toxicRescanHint,
  loadStyleWhitelist,
}
