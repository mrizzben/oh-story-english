#!/usr/bin/env node
"use strict"

// Codex hook adapter for oh-story writing projects. It has no third-party
// dependencies and delegates all story guardrails to the shared story_hook_core.js
// module while preserving Codex's stdin/stdout JSON envelopes.

const fs = require("node:fs")
const path = require("node:path")

const VALID_EVENTS = new Set([
  "session-start",
  "pre-tool-prose-guard",
  "pre-tool-commit-advisory",
  "pre-compact",
  "post-compact",
  "stop",
])

let cachedCore = null
function loadCore() {
  if (!cachedCore) {
    const sibling = path.join(__dirname, "story_hook_core.js")
    cachedCore = fs.existsSync(sibling)
      ? require(sibling)
      : require(path.join(__dirname, "../../templates/hooks/story_hook_core.js"))
  }
  return cachedCore
}

let hookInput = {}

function readHookInput() {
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

function emit(value) {
  if (value && typeof value === "object") process.stdout.write(JSON.stringify(value))
}

function hookContext(event, text) {
  return loadCore().hookContextEnvelope(event, text)
}

function projectRoot() {
  return loadCore().resolveProjectRoot({
    envVars: ["CODEX_PROJECT_DIR", "CLAUDE_PROJECT_DIR"],
    hooksDir: __dirname,
    dotDir: ".codex",
    inputCwd: hookInput.cwd,
    realpath: true,
  })
}

function isPathInside(root, candidate, pathApi = path) {
  return loadCore().isPathInside(root, candidate, pathApi)
}

function findCommand(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const key of ["command", "cmd", "script"]) {
      if (typeof value[key] === "string") return value[key]
    }
    for (const key of ["tool_input", "input", "parameters", "args"]) {
      const found = findCommand(value[key])
      if (found) return found
    }
  }
  return ""
}

function targetPaths(input) {
  const { existingDir, extractProseTargets, extractPatchTargets, resolveTarget } = loadCore()
  const root = projectRoot()
  const inputCwd = existingDir(input.cwd)
  const base = inputCwd && isPathInside(root, inputCwd) ? inputCwd : root
  const name = String(input.tool_name || "")
  const payload = input.tool_input && typeof input.tool_input === "object" && !Array.isArray(input.tool_input)
    ? input.tool_input
    : {}
  const rawTargets = []
  for (const key of ["file_path", "filePath", "path", "target", "filename"]) {
    if (typeof payload[key] === "string") rawTargets.push(payload[key])
  }
  const command = typeof payload.command === "string" ? payload.command : ""
  if (command) {
    if (name === "Bash") rawTargets.push(...extractProseTargets(command))
    else rawTargets.push(...extractPatchTargets(command), ...extractProseTargets(command))
  }
  return [...new Set(rawTargets.filter(Boolean).map((value) => resolveTarget(root, value, base)))]
}

function sessionStart() {
  const messages = loadCore().sessionStartMessages(projectRoot(), {
    host: "codex",
    setupCommand: "$story-setup",
    missingTargetMsg: "[story-setup] .story-deployed is missing the target_cli field; rerun $story-setup.",
    wrongTargetMsg: "[story-setup] This deployment does not include codex; rerun $story-setup and select Codex for Codex hooks/agents.",
    bookContextMsg: (bookRel, ctxRel) =>
      `[story context] Active book: ${bookRel}. Read ${ctxRel} before continuing long-form writing.`,
    bookProjectMsg: (bookRel) => `[story context] Active story project detected: ${bookRel}.`,
  })
  if (messages.length) emit(hookContext("SessionStart", messages.join("\n")))
}

function preToolProseGuard() {
  const { blocked, advisory } = loadCore().evaluatePreToolProse(projectRoot(), targetPaths(hookInput))
  if (blocked) {
    emit({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: blocked,
      },
    })
    return
  }
  if (advisory) emit(hookContext("PreToolUse", advisory))
}

function preToolCommitAdvisory() {
  const { isGitCommitCommand, stagedMarkdownWarnings } = loadCore()
  const command = findCommand(hookInput)
  if (!command || !isGitCommitCommand(command)) return
  const warnings = stagedMarkdownWarnings(projectRoot())
  if (warnings) emit(hookContext("PreToolUse", warnings))
}

function compactSummary() {
  const { discoverActiveBook, safeRelative, gitNullList } = loadCore()
  const root = projectRoot()
  const lines = ["=== Story Compact Summary ==="]
  const book = discoverActiveBook(root)
  if (book) {
    const ctx = path.join(book, "tracking", "context.md")
    if (fs.existsSync(ctx)) {
      let lineCount = 0
      try {
        const text = fs.readFileSync(ctx, "utf8")
        lineCount = text ? text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n").length : 0
      } catch {}
      lines.push(`Writing context: ${safeRelative(root, ctx)} (${lineCount} lines)`)
    } else {
      lines.push(`Active story project: ${safeRelative(root, book)}`)
    }
  } else {
    lines.push("Active state: not found")
  }
  const changed = gitNullList(root, ["diff", "--relative", "--name-only", "-z", "--", "."])
  const staged = gitNullList(root, ["diff", "--relative", "--name-only", "--cached", "-z", "--", "."])
  if (changed !== null && staged !== null) {
    lines.push(`Git: ${changed.length} unstaged, ${staged.length} staged`)
  }
  emit({ systemMessage: lines.join("\n") })
}

function findChangedProseFiles(root) {
  const { isProsePath, gitNullList } = loadCore()
  const out = []
  const seen = new Set()
  const commands = [
    ["diff", "--relative", "--name-only", "-z", "--diff-filter=ACM", "--", "."],
    ["diff", "--relative", "--name-only", "--cached", "-z", "--diff-filter=ACM", "--", "."],
    ["ls-files", "--others", "--exclude-standard", "-z"],
  ]
  for (const args of commands) {
    const entries = gitNullList(root, args)
    if (!entries) continue
    for (const rel of entries) {
      if (!rel.endsWith(".md")) continue
      const abs = path.resolve(root, rel)
      if (seen.has(abs) || !fs.existsSync(abs)) continue
      if (isProsePath(abs)) {
        seen.add(abs)
        out.push(abs)
      }
    }
  }
  return out
}

function stopEvent() {
  // Codex has no PostToolUse, so prose fallback runs on the Stop event against this turn's git-changed prose
  // files (draft.md uses short-form mode with soft reminders, matching the other four hosts' proseAfterWrite).
  // Non-blocking; silent when clean; parse failures always fail open with {continue:true}.
  try {
    const {
      proseDegenerationFindings,
      proseNetFindings,
      loadStyleWhitelist,
      toxicRescanHint,
      safeRelative,
    } = loadCore()
    const root = projectRoot()
    const blocks = []
    let hasHardOrLong = false
    for (const abs of findChangedProseFiles(root)) {
      let text
      try { text = fs.readFileSync(abs, "utf8") } catch { continue }
      const isShort = path.basename(abs) === "draft.md"
      const findings = proseNetFindings(text, loadStyleWhitelist(abs), toxicRescanHint(abs), {
        mode: isShort ? "short" : "long",
      })
      if (findings.length) {
        if (!isShort || proseDegenerationFindings(text).length > 0) {
          hasHardOrLong = true
        }
        blocks.push(`=== ${safeRelative(root, abs)} ===\n${findings.join("\n")}`)
      }
    }
    if (blocks.length) {
      const lead = hasHardOrLong
        ? "=== Prose fallback check (turn-end re-scan, model-independent) ===\nFix hard signals in the prose and re-scan to clean:\n"
        : "=== Prose fallback check (turn-end re-scan, short-form soft reminder, non-blocking) ===\nKeep intentional emotion/reversal/pacing lines; fix the rest during polish:\n"
      emit({
        continue: true,
        systemMessage: lead + blocks.join("\n"),
      })
      return
    }
  } catch {}
  emit({ continue: true })
}

function main() {
  const event = process.argv[2] || ""
  if (!VALID_EVENTS.has(event)) {
    process.stderr.write(`unknown oh-story Codex hook event: ${event}\n`)
    process.exitCode = 2
    return
  }
  hookInput = readHookInput()
  try {
    loadCore()
  } catch (error) {
    process.stderr.write(`[oh-story codex hook] failed to load story_hook_core.js: ${error instanceof Error ? error.message : String(error)}\n`)
    if (event === "stop") emit({ continue: true })
    return
  }
  try {
    if (event === "session-start") sessionStart()
    else if (event === "pre-tool-prose-guard") preToolProseGuard()
    else if (event === "pre-tool-commit-advisory") preToolCommitAdvisory()
    else if (event === "pre-compact") compactSummary()
    else if (event === "post-compact") compactSummary()
    else if (event === "stop") stopEvent()
  } catch (error) {
    process.stderr.write(`[oh-story codex hook] ${error instanceof Error ? error.message : String(error)}\n`)
    if (event === "stop") emit({ continue: true })
  }
}

if (require.main === module) main()

module.exports = {
  isPathInside,
  findChangedProseFiles,
}
