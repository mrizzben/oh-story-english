import type { Plugin } from "@opencode/plugin"
import * as fs from "node:fs"
import * as path from "node:path"
import { execSync } from "node:child_process"
import {
  sessionStartMessages,
  discoverActiveBook,
  safeRelative,
  resolveTarget,
  extractProseTargets,
  extractPatchTargets,
  proseBlockReason,
  prosePreWriteWarnings,
  formatPreWriteAdvisory,
  proseAfterWrite,
  isGitCommitCommand,
  stagedMarkdownWarnings,
} from "./lib/story_hook_core.js"

// OpenCode 2.x plugin API only (default export `{ id, setup }`). The 1.x loader cannot read this shape and
// logs one "failed to load plugin" line before continuing — the whole guard silently fails, so story-setup
// checks the version before deploying.
//
// Prose-guard detection (light deterministic AI-tell net, outline guard, word/write/title checks,
// prose target extraction) shares story_hook_core.js with the Claude/Codex/ZCode/Antigravity hooks and
// deploys alongside this plugin to .opencode/plugins/lib/story_hook_core.js. It lives in lib/ rather
// than flat because every .ts/.js under plugins/ loads as a plugin; only subdirectories with server.* /
// index.* / tui.* / rpc.* entry files count as plugin packages, and lib/ must not contain those names.
// Only OpenCode host pieces live here: project root resolution, event model (tool execute.before/after,
// session compaction), and appending findings to the write-tool result envelope.
// Shared-core behavior and AI-tell parity with check-ai-patterns.js are guarded by test-story-hook-core.mjs.

type ToolInput = Record<string, unknown>
type TextPart = { type: "text"; text: string }

function realpathBest(value: string): string {
  try {
    return typeof fs.realpathSync.native === "function"
      ? fs.realpathSync.native(value)
      : fs.realpathSync(value)
  } catch {
    return path.resolve(value)
  }
}

// OpenCode 2.x background services handle multiple projects in one process, so process.cwd() is not
// the user project: resolve every path from the plugin location (ctx.location.directory, the session
// working directory). The project root is its git toplevel.
function projectRoot(directory: string): string {
  try {
    return realpathBest(
      execSync("git rev-parse --show-toplevel", {
        cwd: directory,
        encoding: "utf-8",
        stdio: ["pipe", "pipe", "pipe"],
        // Windows: without this, git flashes a console window as the plugin loads.
        windowsHide: true,
      }).trim()
    )
  } catch {
    return realpathBest(directory)
  }
}

// Baseline for relative paths: use the tool's workdir (shell) relative to the session directory,
// and reject anything that escapes the project root; otherwise use the session directory.
function targetBase(root: string, directory: string, input: ToolInput): string {
  const raw = input.workdir
  if (typeof raw !== "string" || !raw.trim()) return directory
  let candidate = path.resolve(directory, raw)
  let canonicalRoot = path.resolve(root)
  try {
    if (!fs.statSync(candidate).isDirectory()) return directory
    candidate = realpathBest(candidate)
    canonicalRoot = realpathBest(root)
  } catch {
    return directory
  }
  const relative = path.relative(canonicalRoot, candidate)
  return relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)
    ? directory
    : candidate
}

function tryGit(root: string, args: string): string {
  try {
    return execSync(`git ${args}`, {
      cwd: root,
      encoding: "utf-8",
      stdio: ["pipe", "pipe", "pipe"],
      // Windows: without this, git flashes a console window as the plugin loads.
      windowsHide: true,
    }).trim()
  } catch {
    return ""
  }
}

function asInput(value: unknown): ToolInput {
  return value && typeof value === "object" ? (value as ToolInput) : {}
}

function text(input: ToolInput, key: string): string {
  const value = input[key]
  return typeof value === "string" ? value : ""
}

const STORY_SUBAGENTS = new Set([
  "chapter-extractor",
  "character-designer",
  "consistency-checker",
  "narrative-writer",
  "story-architect",
  "story-explorer",
  "story-researcher",
])

// Write targets for file-mutation tools. `patch` is an edit-class tool (permission is edit like
// write/edit); some models expose only patch and hide write/edit — missing this branch disables the
// guard entirely. Target extraction (*** Add/Update File: and *** Move to: destinations) reuses the
// shared core with the same criteria as the ZCode/Codex adapters; Move must use the destination, or a
// move patch could slip an un-outlined draft into manuscript/.
function mutationTargets(tool: string, input: ToolInput): string[] {
  if (tool === "write" || tool === "edit") {
    const filePath = text(input, "path")
    return filePath ? [filePath] : []
  }
  if (tool === "patch") return extractPatchTargets(text(input, "patchText"))
  return []
}

function proseTargets(tool: string, input: ToolInput): string[] {
  return tool === "shell" ? extractProseTargets(text(input, "command")) : mutationTargets(tool, input)
}

function sessionContextOutput(directory: string): string {
  return sessionStartMessages(projectRoot(directory), {
    host: "opencode",
    setupCommand: "/story-setup",
    missingTargetMsg: "[story-setup] .story-deployed is missing target_cli; rerun /story-setup.",
    wrongTargetMsg:
      "[story-setup] This deployment does not include opencode; rerun /story-setup and select OpenCode for OpenCode project support.",
    bookContextMsg: (bookRel: string, ctxRel: string) =>
      `[story context] Active book: ${bookRel}. Read ${ctxRel} before continuing long-form writing.`,
    bookProjectMsg: (bookRel: string) => `[story context] Detected writing project: ${bookRel}.`,
  }).join("\n")
}

function preCompactOutput(directory: string): string {
  const root = projectRoot(directory)
  const lines = ["=== Pre-Compact Summary ==="]
  const bookDir = discoverActiveBook(root)
  if (bookDir) {
    const ctxPath = path.join(bookDir, "tracking", "context.md")
    if (fs.existsSync(ctxPath)) {
      const lineCount = fs.readFileSync(ctxPath, "utf-8").split("\n").length
      const relPath = safeRelative(root, ctxPath)
      lines.push(`Writing context: ${relPath} (${lineCount} lines)`)
    } else {
      lines.push("Active state: not found")
    }
  } else {
    lines.push("Active state: not found")
  }

  const changed = tryGit(root, "diff --name-only")
  const staged = tryGit(root, "diff --name-only --cached")
  const changedCount = changed ? changed.split("\n").filter(Boolean).length : 0
  const stagedCount = staged ? staged.split("\n").filter(Boolean).length : 0
  lines.push(`Git: ${changedCount} unstaged, ${stagedCount} staged`)

  lines.push("=== Pre-Compact Complete ===")
  return lines.join("\n")
}

function resultContains(
  result: { content?: string | ReadonlyArray<unknown>; output?: unknown },
  needle: string
): boolean {
  if (typeof result.content === "string") return result.content.includes(needle)
  if (Array.isArray(result.content)) {
    return result.content.some(
      (part) =>
        Boolean(part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string") &&
        (part as { text: string }).text.includes(needle)
    )
  }
  const output = typeof result.output === "string" ? result.output : JSON.stringify(result.output ?? "")
  return output.includes(needle)
}

// Append findings after the tool result content the model sees. When content is absent, OpenCode
// serializes output to text for the model; fill the same shape before appending so the original result is kept.
function appendNote(
  result: { content?: string | ReadonlyArray<unknown>; output?: unknown },
  note: string
): string | ReadonlyArray<unknown> {
  const content = result.content
  if (typeof content === "string") return `${content}\n\n${note}`
  const base: ReadonlyArray<unknown> =
    content && content.length > 0
      ? content
      : [{ type: "text", text: typeof result.output === "string" ? result.output : JSON.stringify(result.output ?? "") }]
  return [...base, { type: "text", text: note } satisfies TextPart]
}

export default {
  id: "oh-story.story-hooks",
  async setup(ctx) {
    const directory = realpathBest(ctx.location.directory)
    const seenSessions = new Set<string>()
    const pendingCommitWarnings = new Map<string, string>()
    const pendingPreWriteWarnings = new Map<string, string>()

    // Inject deployment status, active book context, and continuity gap reminders before the first model
    // request of a session (skip subagents and later turns in the same session).
    await ctx.session.hook("context", (event) => {
      if (typeof event.agent === "string" && STORY_SUBAGENTS.has(event.agent)) return
      const sessionID = typeof event.sessionID === "string" ? event.sessionID : ""
      if (sessionID) {
        if (seenSessions.has(sessionID)) return
        seenSessions.add(sessionID)
      }
      const contextMsg = sessionContextOutput(directory)
      if (contextMsg) event.system.push({ type: "text", text: contextMsg })
    })

    // Before compaction, put current writing-context location into the summary request system prompt so the
    // summary includes which book and state file to continue. OpenCode has no post-compact hook.
    await ctx.session.hook("compaction", (event) => {
      const preMsg = preCompactOutput(directory)
      if (preMsg) event.system.push({ type: "text", text: preMsg })
    })

    await ctx.tool.hook("execute.before", (event) => {
      const input = asInput(event.input)
      const command = event.tool === "shell" ? text(input, "command") : ""
      const targets = proseTargets(event.tool, input)
      const isCommit = event.tool === "shell" && isGitCommitCommand(command)

      // Non-writing tools (read/grep/glob/...) and non-git-commit calls return here immediately:
      // projectRoot() runs synchronous execSync and the plugin stays resident in the OpenCode server
      // process, so only fork git when there are targets or a staged commit to check.
      if (targets.length === 0 && !isCommit) return

      const root = projectRoot(directory)
      const callKey = typeof event.id === "string" && event.id ? event.id : "__default__"
      if (targets.length > 0) {
        const base = targetBase(root, directory, input)
        const warnings: string[] = []
        for (const target of [...new Set(targets)]) {
          const abs = resolveTarget(root, target, base)
          const reason = proseBlockReason(root, abs)
          if (reason) {
            const source = event.tool === "shell" ? "Detected prose write target from Shell command." : "Detected prose write target."
            throw new Error(`${reason} (${source})`)
          }
          warnings.push(...prosePreWriteWarnings(root, abs))
        }
        const advisory = formatPreWriteAdvisory(warnings)
        if (advisory) pendingPreWriteWarnings.set(callKey, advisory)
        else pendingPreWriteWarnings.delete(callKey)
      }

      if (isCommit) {
        const warning = stagedMarkdownWarnings(root)
        if (warning) pendingCommitWarnings.set(callKey, warning)
        else pendingCommitWarnings.delete(callKey)
      }
    })

    // Prose fallback check and git commit / pre-write soft-gate reminders: after a prose write (write/edit/patch
    // and shell redirects) run the light deterministic net (truncation/refusal/workflow terms/repeats + write size/title
    // duplication), and append pre-write reminders plus commit warnings captured before the commit (if pre-commit did not
    // print them) to the tool result content for the model. Non-target calls and clean runs leave the result untouched.
    await ctx.tool.hook("execute.after", (event) => {
      const callKey = typeof event.id === "string" && event.id ? event.id : "__default__"
      const commitWarning = pendingCommitWarnings.get(callKey) ?? ""
      pendingCommitWarnings.delete(callKey)
      const preWriteWarning = pendingPreWriteWarnings.get(callKey) ?? ""
      pendingPreWriteWarnings.delete(callKey)
      if (event.status !== "completed") return
      const input = asInput(event.input)
      const targets = proseTargets(event.tool, input)
      if (targets.length === 0 && !commitWarning && !preWriteWarning) return
      try {
        const notes: string[] = []
        if (preWriteWarning) notes.push(preWriteWarning)
        if (targets.length > 0) {
          const root = projectRoot(directory)
          const base = targetBase(root, directory, input)
          for (const target of [...new Set(targets)]) {
            const note = proseAfterWrite(root, resolveTarget(root, target, base))
            if (note) notes.push(note)
          }
        }
        if (commitWarning && !resultContains(event.result, "Story Commit Warnings")) {
          notes.push(commitWarning)
        }
        if (notes.length) {
          event.result = { ...event.result, content: appendNote(event.result, notes.join("\n\n")) }
        }
      } catch {
        // Fallback must never block the flow: parse failures fail open
      }
    })
  },
} satisfies Plugin.Plugin
