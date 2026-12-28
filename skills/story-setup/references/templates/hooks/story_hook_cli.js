#!/usr/bin/env node
"use strict"

// story_hook_cli.js — unified Claude Code Node.js hook adapter.
// Handles all 8 Claude Code hook events registered in .claude/settings.local.json,
// plus the `analysis-input-guard` inline guard from chapter-extractor.md frontmatter.
// Shared prose guards / fallback net / gap detection / continuity / commit checks
// live in story_hook_core.js in the same directory (all five hosts byte-identical,
// guarded by lint-repo.py --only shared).

const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { spawnSync } = require("node:child_process")

const REQUIRED_HOOK_FILES = ["run-story-hook.sh", "story_hook_cli.js", "story_hook_core.js"]
const NESTED_INPUT_KEYS = ["tool_input", "input", "parameters", "args"]

function readStdin() {
  if (process.stdin.isTTY) return ""
  try {
    return fs.readFileSync(0, "utf8")
  } catch {
    return ""
  }
}

function readRawInput() {
  return process.env.CLAUDE_TOOL_INPUT || process.env.HOOK_INPUT || readStdin()
}

function digString(value, keys, allowEmpty = false) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const key of keys) {
      const found = value[key]
      if (typeof found === "string" && (allowEmpty || found)) return found
    }
    for (const key of NESTED_INPUT_KEYS) {
      const found = digString(value[key], keys, allowEmpty)
      if (found) return found
    }
  }
  return ""
}

const digTargetPath = (value) => digString(value, ["file_path", "path", "filePath"])
const digCommand = (value) => digString(value, ["command", "cmd", "script"], true)
const digWorkingDirectory = (value) =>
  digString(value, ["cwd", "working_directory", "workingDirectory"])

function existingDirFallback(value) {
  if (typeof value !== "string" || !value.trim()) return null
  try {
    const resolved = fs.realpathSync(path.resolve(value))
    return fs.statSync(resolved).isDirectory() ? resolved : null
  } catch {
    return null
  }
}

function deployedWorkspaceRoot() {
  try {
    const hooksDir = path.resolve(__dirname)
    if (path.basename(hooksDir) === "hooks" && path.basename(path.dirname(hooksDir)) === ".claude") {
      const root = path.dirname(path.dirname(hooksDir))
      if (fs.existsSync(root) && fs.statSync(root).isDirectory()) return fs.realpathSync(root)
    }
  } catch {}
  return null
}

function projectRoot(input = null) {
  const envRoot = existingDirFallback(process.env.CLAUDE_PROJECT_DIR)
  if (envRoot) return envRoot
  const inputCwd = input ? existingDirFallback(digWorkingDirectory(input)) : null
  const cwd = inputCwd || process.cwd()
  try {
    const result = spawnSync("git", ["rev-parse", "--show-toplevel"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    })
    if (result.status === 0 && result.stdout.trim()) {
      const gitRoot = existingDirFallback(result.stdout.trim())
      if (gitRoot) return gitRoot
    }
  } catch {}
  const deployed = deployedWorkspaceRoot()
  if (deployed) return deployed
  return existingDirFallback(cwd) || path.resolve(cwd)
}

function isPathInside(root, candidate, pathApi = path) {
  const relation = pathApi.relative(root, candidate)
  return relation === "" || (
    !pathApi.isAbsolute(relation)
    && relation !== ".."
    && !relation.startsWith(`..${pathApi.sep}`)
  )
}

function targetBase(root, obj) {
  const requested = existingDirFallback(digWorkingDirectory(obj))
  if (requested && isPathInside(root, requested)) return requested
  return root
}

function gitText(root, args) {
  try {
    const result = spawnSync("git", ["-C", root, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    })
    if (result.status === 0 && result.stdout) return result.stdout.replace(/\r?\n$/, "")
  } catch {}
  return ""
}

function gitNullCount(root, args) {
  try {
    const result = spawnSync("git", ["-C", root, "-c", "core.quotepath=false", ...args], {
      encoding: "buffer",
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    })
    if (result.status === 0 && result.stdout) {
      return result.stdout.toString("utf8").split("\0").filter(Boolean).length
    }
  } catch {}
  return 0
}

function compareSemver(a, b) {
  const pa = String(a).split(".").map((n) => Number.parseInt(n, 10) || 0)
  const pb = String(b).split(".").map((n) => Number.parseInt(n, 10) || 0)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0)
    if (diff !== 0) return diff
  }
  return 0
}

function checkVersionUpdate(root) {
  if (process.env.STORY_NO_UPDATE_CHECK) return ""
  const home = process.env.HOME || process.env.USERPROFILE || os.homedir() || ""
  const candidates = [
    path.join(root, ".claude", "skills", "story", "VERSION"),
    home ? path.join(home, ".claude", "skills", "story", "VERSION") : "",
  ].filter(Boolean)
  const vfile = candidates.find((candidate) => fs.existsSync(candidate))
  if (!vfile) return ""
  let cur = ""
  try {
    cur = fs.readFileSync(vfile, "utf8").replace(/[^0-9.]/g, "")
  } catch {
    return ""
  }
  if (!cur) return ""
  const cacheBase = home || root
  const cacheFile = path.join(cacheBase, ".claude", ".story-update-cache")
  const now = Math.floor(Date.now() / 1000)
  let last = 0
  let latest = ""
  try {
    if (fs.existsSync(cacheFile)) {
      const lines = fs.readFileSync(cacheFile, "utf8").split(/\r?\n/)
      const parsedLast = Number.parseInt(lines[0] || "0", 10)
      if (Number.isFinite(parsedLast)) last = parsedLast
      latest = (lines[1] || "").trim()
    }
  } catch {}

  if (now - last < 86400) return ""

  latest = ""
  let latestRepo = "zenstory-ai/oh-story"
  try {
    const res = spawnSync(
      "curl",
      ["-fsSL", "--max-time", "5", "https://api.github.com/repos/zenstory-ai/oh-story/releases/latest"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true }
    )
    if (res.status === 0 && res.stdout) {
      const tagMatch = res.stdout.match(/"tag_name"\s*:\s*"([^"]+)"/)
      const verMatch = tagMatch && tagMatch[1].match(/[0-9][0-9.]*/)
      if (verMatch) latest = verMatch[0]
      const urlMatch = res.stdout.match(/"html_url"\s*:\s*"https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/releases\//)
      if (urlMatch) latestRepo = urlMatch[1]
    }
  } catch {}

  try {
    fs.mkdirSync(path.dirname(cacheFile), { recursive: true })
    fs.writeFileSync(cacheFile, `${now}\n${latest}\n`, "utf8")
  } catch {}

  if (latest && latest !== cur && compareSemver(latest, cur) > 0) {
    return `[INFO] A new Oh Story version v${latest} is available (current v${cur}). Update with npx skills add ${latestRepo} -y -g, then rerun /story-setup; or tell /story "check for updates". Disable notices: export STORY_NO_UPDATE_CHECK=1\n`
  }
  return ""
}

function countFileLines(file) {
  try {
    const text = fs.readFileSync(file, "utf8")
    if (!text) return 0
    return text.endsWith("\n") ? text.split("\n").length - 1 : text.split("\n").length
  } catch {
    return 0
  }
}

function hasTopLevelMarkdown(dirPath) {
  try {
    return fs.readdirSync(dirPath, { withFileTypes: true }).some((entry) => entry.isFile() && entry.name.endsWith(".md"))
  } catch {
    return false
  }
}

function handleSessionStart(core) {
  const raw = readRawInput()
  let obj = {}
  try {
    if (raw.trim()) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) obj = parsed
    }
  } catch {}

  const root = projectRoot(obj)
  const source = typeof obj.source === "string" ? obj.source : ""
  let output = ""

  const pendingRestart = path.join(root, ".claude", ".agents-pending-restart")
  if (fs.existsSync(pendingRestart) && source !== "compact" && source !== "clear") {
    output += "[INFO] story-setup just deployed/updated agents and this session reloaded — custom agents such as story-architect and narrative-writer are now registered and available.\n"
    output += "  If a writing skill still asks to spawn a subagent and falls back to solo, you are still in the session from deployment; start a fresh Claude Code session.\n\n"
    try { fs.unlinkSync(pendingRestart) } catch {}
  }

  const sentinel = core.readSentinel(root)
  if (sentinel !== null) {
    const missingHooks = REQUIRED_HOOK_FILES.filter((file) => !fs.existsSync(path.join(root, ".claude", "hooks", file)))
    if (missingHooks.length) {
      output += `[WARN] .story-deployed exists but is missing hooks: ${missingHooks.join(" ")}\n`
      output += "  Fix: rerun /story-setup to restore the missing hooks.\n\n"
    }

    const versionNotice = core.agentsVersionNotice(root, { sentinel, setupCommand: "/story-setup" })
    if (versionNotice) {
      output += `${versionNotice}\n\n`
    }

    for (const field of ["setup_skill_version", "target_cli", "resolver_strategy", "references_dir"]) {
      if (!sentinel[field]) {
        output += `[WARN] .story-deployed is missing the ${field} field. Re-run /story-setup to refresh deployment metadata.\n\n`
      }
    }

    const refsRaw = sentinel.references_dir || ""
    if (refsRaw) {
      const missingRefs = []
      for (const entry of refsRaw.split(",").map((item) => item.trim()).filter(Boolean)) {
        const resolved = path.isAbsolute(entry) ? entry : path.resolve(root, entry)
        if (!hasTopLevelMarkdown(resolved)) missingRefs.push(entry)
      }
      if (missingRefs.length) {
        output += `[WARN] story-setup reference packs are missing or empty: ${missingRefs.join(", ")}. Re-run /story-setup; if this persists after a rerun, the skill package itself is incomplete — reinstall oh-story with your install method (npx skills add or the marketplace panel) before deploying.\n\n`
      }
    }
  } else {
    output += "[WARN] Writing environment is not deployed. Run /story-setup to initialize.\n\n"
  }

  const branch = gitText(root, ["branch", "--show-current"])
  if (branch) {
    output += "=== Writing Progress ===\n"
    output += `Branch: ${branch}\n`
    const recent = gitText(root, ["log", "--oneline", "-5"])
    if (recent) output += `${recent}\n`
    output += "\n"
  }

  const book = core.discoverActiveBook(root)
  if (book) {
    const contextFile = path.join(book, "tracking", "context.md")
    if (fs.existsSync(contextFile)) {
      let snapshot = ""
      try {
        snapshot = fs.readFileSync(contextFile, "utf8").split(/\r?\n/).slice(0, 18).join("\n")
      } catch {}
      output += `--- Current Position ---\n${snapshot}\n---\n\n`
    }
  }

  const incomplete = core.discoverIncompleteAnalyses(root)
  if (incomplete.length > 0) {
    output += `[INFO] ${incomplete.length} incomplete analyses in deconstructions/. Run /story-long-analyze or /story-short-analyze.\n`
  }

  output += checkVersionUpdate(root)

  if (output) process.stdout.write(output)
}

function handleDetectStoryGaps(core) {
  const root = projectRoot()
  const out = core.detectStoryGaps(root)
  if (out) process.stdout.write(out)
}

function formatLocalTimestamp(date) {
  const pad = (n) => String(n).padStart(2, "0")
  const offsetMin = -date.getTimezoneOffset()
  const sign = offsetMin >= 0 ? "+" : "-"
  const abs = Math.abs(offsetMin)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${pad(Math.floor(abs / 60))}${pad(abs % 60)}`
}

function handleSessionEnd(core) {
  if (process.env.STORY_SESSION_LOG !== "1") return
  const root = projectRoot()
  const book = core.discoverActiveBook(root)
  if (!book) return
  const trackingDir = path.join(book, "tracking")
  try {
    if (fs.existsSync(trackingDir) && fs.statSync(trackingDir).isDirectory()) {
      fs.appendFileSync(path.join(trackingDir, "session-log.txt"), `[${formatLocalTimestamp(new Date())}] session ended\n`, "utf8")
    }
  } catch {}
}

function handlePreCompact(core) {
  const root = projectRoot()
  const lines = ["=== Pre-Compact Summary ==="]
  const book = core.discoverActiveBook(root)
  const ctx = book ? path.join(book, "tracking", "context.md") : ""
  if (book && fs.existsSync(ctx)) {
    lines.push(`Writing context: ${core.safeRelative(root, ctx)} (${countFileLines(ctx)} lines)`)
  } else {
    lines.push("Active state: not found")
  }
  const changed = gitNullCount(root, ["diff", "--name-only", "-z"])
  const staged = gitNullCount(root, ["diff", "--name-only", "--cached", "-z"])
  lines.push(`Git: ${changed} unstaged, ${staged} staged`)
  lines.push("=== Pre-Compact Complete ===")
  process.stdout.write(lines.join("\n") + "\n")
}

function handlePostCompact(core) {
  const root = projectRoot()
  const book = core.discoverActiveBook(root)
  const ctx = book ? path.join(book, "tracking", "context.md") : ""
  if (book && fs.existsSync(ctx)) {
    process.stdout.write(`Context was compacted. Read ${core.safeRelative(root, ctx)} (${countFileLines(ctx)} lines) to restore writing context.\n`)
  } else {
    process.stdout.write("Context was compacted. Check tracking/context.md to restore context.\n")
  }
}

function handlePreToolProseGuard(core) {
  const raw = readRawInput()
  if (!raw || !raw.trim()) return
  let obj
  try {
    obj = JSON.parse(raw)
  } catch (error) {
    const detail = error && error.message ? error.message : String(error)
    process.stderr.write(`⚠ Bash prose write guard failed to parse input; allowing this write (fail-open); use Write/Edit or fix the hook: ${detail}\n`)
    return
  }

  const root = projectRoot(obj)
  const base = targetBase(root, obj)
  const directTarget = digTargetPath(obj)
  if (directTarget) {
    const abs = core.resolveTarget(root, directTarget, base)
    const reason = core.proseBlockReason(root, abs)
    if (reason) {
      process.stderr.write(`${reason}\n`)
      process.exit(2)
    }
    const advisory = core.formatPreWriteAdvisory(core.prosePreWriteWarnings(root, abs))
    if (advisory) {
      process.stdout.write(JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          additionalContext: advisory,
        },
      }) + "\n")
    }
    return
  }

  const shellCommand = digCommand(obj)
  if (!shellCommand) return
  const seen = new Set()
  const warnings = []
  for (const target of core.extractProseTargets(shellCommand)) {
    const abs = core.resolveTarget(root, target, base)
    if (seen.has(abs)) continue
    seen.add(abs)
    const reason = core.proseBlockReason(root, abs)
    if (reason) {
      process.stderr.write(`${reason} (Detected a prose write target from the Bash command.)\n`)
      process.exit(2)
    }
    warnings.push(...core.prosePreWriteWarnings(root, abs))
  }
  const advisory = core.formatPreWriteAdvisory(warnings)
  if (advisory) {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        additionalContext: advisory,
      },
    }) + "\n")
  }
}

function handlePreToolCommitAdvisory(core) {
  let command = process.env.STORY_COMMIT_COMMAND || ""
  let obj = {}
  if (!command) {
    const raw = readRawInput()
    if (!raw || !raw.trim()) return
    try {
      obj = JSON.parse(raw)
    } catch {
      return
    }
    command = digCommand(obj)
  }
  if (!command || !core.isGitCommitCommand(command)) return
  const root = projectRoot(obj)
  const warnings = core.stagedMarkdownWarnings(root)
  if (warnings) process.stdout.write(`${warnings}\n`)
}

function handlePostToolProseCheck(core) {
  const raw = readRawInput()
  if (!raw || !raw.trim()) return
  let obj
  try {
    obj = JSON.parse(raw)
  } catch {
    return
  }
  const target = digTargetPath(obj)
  if (!target) return
  const root = projectRoot(obj)
  const base = targetBase(root, obj)
  const abs = core.resolveTarget(root, target, base)
  const out = core.proseAfterWrite(root, abs)
  if (out) process.stdout.write(`${out}\n`)
}

function canonicalPath(value) {
  let cur = path.resolve(value)
  const tail = []
  while (true) {
    try {
      const real = fs.realpathSync(cur)
      return tail.length ? path.join(real, ...tail.reverse()) : real
    } catch {
      const parent = path.dirname(cur)
      if (parent === cur) return path.resolve(value)
      tail.push(path.basename(cur))
      cur = parent
    }
  }
}

function handleAnalysisInputGuard() {
  // chapter-extractor PreToolUse(Write) inline guard: it may write only batch results to
  // {analysis dir}/_analysis_cache/input-{RAW|REUSE}-{start}-{end}.md (or input-{batchId}.md).
  // The analysis dir is identified by _meta.json, _progress.md, or chapter_index.csv and must
  // sit inside the project root. Exit 2 blocks and returns the reason to the subagent; missing
  // input means we cannot judge, so fail open (the commit script still validates file content).
  const raw = readRawInput()
  let obj
  try {
    obj = JSON.parse(raw)
  } catch {
    process.exit(0)
  }
  const target = digTargetPath(obj)
  if (!target) process.exit(0)
  const root = canonicalPath(process.env.CLAUDE_PROJECT_DIR || digString(obj, ["cwd"]) || process.cwd())
  const absolute = canonicalPath(path.resolve(root, target))
  const reasons = []
  const base = path.basename(absolute)
  const batch = /^input-(?:(RAW|REUSE)-(\d+)-(\d+)|([A-Za-z0-9][A-Za-z0-9_-]*))\.md$/i.exec(base)
  if (!batch) reasons.push("File name must be input-{RAW|REUSE}-{start}-{end}.md or input-{batchId}.md")
  else if (batch[2] && (Number(batch[2]) < 1 || Number(batch[3]) < Number(batch[2]))) reasons.push("Invalid chapter range in batch name")
  const cacheDir = path.dirname(absolute)
  const bookDir = path.dirname(cacheDir)
  if (path.basename(cacheDir) !== "_analysis_cache") {
    reasons.push("Only files under the analysis directory's _analysis_cache/ may be written")
  } else if (!["_meta.json", "_progress.md", "chapter_index.csv"].some((name) => fs.existsSync(path.join(bookDir, name)))) {
    reasons.push("Parent directory is not an analysis directory (missing _meta.json / _progress.md / chapter_index.csv)")
  }
  if (!isPathInside(root, absolute)) reasons.push("Path is outside the project directory")
  if (reasons.length) {
    process.stderr.write(
      `Blocked chapter-extractor write: ${target}\n${reasons.join("; ")}.\n` +
        "Only write to {analysis dir}/_analysis_cache/input-{batch id}.md (batch id like RAW-4-6) provided by the caller; write no other file."
    )
    process.exit(2)
  }
}

function main() {
  const command = process.argv[2] || ""
  if (command === "analysis-input-guard") {
    handleAnalysisInputGuard()
    return
  }

  let core
  try {
    core = require("./story_hook_core.js")
  } catch (error) {
    const detail = error && error.message ? error.message : String(error)
    if (command === "pre-tool-prose-guard") {
      process.stderr.write(`⚠ Bash prose write guard failed to load; allowing this write (fail-open); use Write/Edit or fix the hook: ${detail}\n`)
      return
    }
    if (command === "session-start") {
      process.stdout.write(`[WARN] story_hook_core.js failed to load: ${detail}. Re-run /story-setup to restore.\n`)
      return
    }
    process.stderr.write(`[oh-story claude hook] failed to load story_hook_core.js: ${detail}\n`)
    return
  }

  try {
    if (command === "session-start") handleSessionStart(core)
    else if (command === "detect-story-gaps") handleDetectStoryGaps(core)
    else if (command === "session-end") handleSessionEnd(core)
    else if (command === "pre-compact") handlePreCompact(core)
    else if (command === "post-compact") handlePostCompact(core)
    else if (command === "pre-tool-prose-guard") handlePreToolProseGuard(core)
    else if (command === "pre-tool-commit-advisory") handlePreToolCommitAdvisory(core)
    else if (command === "post-tool-prose-check") handlePostToolProseCheck(core)
    else {
      process.stderr.write(`unknown oh-story Claude hook event: ${command}\n`)
      process.exit(2)
    }
  } catch (error) {
    const detail = error && error.message ? error.message : String(error)
    if (command === "pre-tool-prose-guard") {
      process.stderr.write(`⚠ Bash prose write guard failed; allowing this write (fail-open); use Write/Edit or fix the hook: ${detail}\n`)
      return
    }
    process.stderr.write(`[oh-story claude hook] ${detail}\n`)
  }
}

if (require.main === module) main()

function loadCoreOrNull() {
  try {
    return require("./story_hook_core.js")
  } catch {
    return null
  }
}

module.exports = {
  get CURRENT_AGENTS_VERSION() {
    const core = loadCoreOrNull()
    return core ? core.CURRENT_AGENTS_VERSION : undefined
  },
  REQUIRED_HOOK_FILES,
  projectRoot,
  checkVersionUpdate,
  readSentinel(root) {
    const core = loadCoreOrNull()
    return core ? core.readSentinel(root) : null
  },
  isPathInside,
}
