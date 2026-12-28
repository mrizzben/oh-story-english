#!/usr/bin/env node
"use strict"

// Generate OpenCode 2.x agents (native `permissions:` rule list), slash
// commands, and AGENTS.md.tmpl from the canonical Claude templates at deploy
// time. Zero third-party dependencies; works inside standalone story-setup installs.

import fs from "node:fs"
import path from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"
import { SAFE_NAME_RE, isMainModule, parseCapabilityList, publishFiles } from "./agent-gen-utils.mjs"

export { publishFiles }

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_AGENTS_SOURCE = path.resolve(SCRIPT_DIR, "../references/templates/agents")
const DEFAULT_CLAUDE_TMPL = path.resolve(SCRIPT_DIR, "../references/templates/CLAUDE.md.tmpl")
const DEFAULT_OPENCODE_AGENTS_TMPL = path.resolve(SCRIPT_DIR, "../references/opencode/AGENTS.md.tmpl")

// Shell step wording in agent bodies: "Run `command`" / "Execute `command`".
const BODY_COMMAND_RE = /(?<![A-Za-z-])(?:Execute|Run|Invoke)\s+`([^`]+)`/g
const BODY_DELEGATION_RE = /\b(?:caller|parent|main session|user|prompted)\b/i
const WRITE_GUARD_RE = /story_hook_cli\.js\s+([a-z][a-z0-9-]*-guard)\b/
const WRITE_HOOK_MATCHER_RE = /^\s*-?\s*matcher:\s*["']?([^"'\n]*)/gm

const TOOL_PERMISSIONS = [
  ["read", new Set(["Read"])],
  ["glob", new Set(["Glob"])],
  ["grep", new Set(["Grep"])],
  ["edit", new Set(["Write", "Edit"])],
  ["shell", new Set(["Bash"])],
]
const SUPPORTED_TOOLS = new Set(["Read", "Glob", "Grep", "Write", "Edit", "Bash"])

const WRITE_GUARD_EDIT_RESOURCES = {
  "analysis-input-guard": [
    "_analysis_cache/input-RAW-*.md",
    "*/_analysis_cache/input-RAW-*.md",
    "_analysis_cache/input-REUSE-*.md",
    "*/_analysis_cache/input-REUSE-*.md",
  ],
}

export const COMMANDS = [
  ["browser-cdp", "Browser automation. Control Chrome through the CDP protocol, reuse existing login sessions, and run browser automation tasks.", "Use the browser-cdp skill to run browser automation through the CDP protocol, such as scraping data or controlling the browser."],
  ["story-cover", "Book cover generation. Analyze the title and genre, then generate a professional cover image.", "Use the story-cover skill to analyze and generate a cover image for my book."],
  ["story-deslop", "Prose de-AI cleanup. Detect and remove AI writing tells so the text reads naturally.", "Use the story-deslop skill to detect and remove AI writing tells from my prose."],
  ["story-import", "Import existing fiction. Reverse-parse a finished manuscript into the standard project layout.", "Use the story-import skill to import my existing manuscript into the standard writing project layout."],
  ["story-long-analyze", "Long fiction deconstruction. Break down chapters, characters, payoffs, and pacing in long fiction.", "Use the story-long-analyze skill to deconstruct a long-form story."],
  ["story-long-scan", "Long fiction market scan. Analyze ranking data from Royal Road, Wattpad, Amazon Kindle Unlimited charts, and reader communities to find market trends.", "Use the story-long-scan skill to scan and analyze long-form fiction market rankings."],
  ["story-long-write", "Long fiction writing. Guide a novel from outline to manuscript, chapter by chapter.", "Use the story-long-write skill to help me write long-form fiction."],
  ["story-publish", "Prepare publishing metadata for a platform; verify sources, requirements, and fields still to confirm.", "Use the story-publish skill to prepare platform book metadata and check current requirements."],
  ["story-review", "Multi-perspective adversarial review. Use multiple agents to review the work from several angles.", "Use the story-review skill to review my work from multiple perspectives."],
  ["story-setup", "Writing environment setup and checks. Deploy hooks, rules, agents, project instructions, and other infrastructure; pass check to inspect without changing files.", "Use the story-setup skill to handle writing toolkit infrastructure: deploy with no arguments, or only check and report with `check`."],
  ["story-short-analyze", "Short fiction deconstruction. Break down the story core, structure, emotional arc, and reversals of a short story.", "Use the story-short-analyze skill to deconstruct a short story."],
  ["story-short-scan", "Short fiction market scan. Analyze trending short-story data from Amazon Kindle Short Reads, Wattpad/Ream, Royal Road, magazines, and newsletters.", "Use the story-short-scan skill to scan and analyze short-form fiction market rankings."],
  ["story-short-write", "Short fiction writing. Guide a short story from concept to final draft.", "Use the story-short-write skill to help me write a short story."],
  ["story", "Oh Story toolbox router. Automatically dispatch an unclear request to the right writing, analysis, or market-scan tool.", "Use the story skill to route my request to the right writing tool."],
]

const USAGE =
  "Usage: node generate-opencode-assets.mjs [--source DIR] [--opencode-dir DIR] [--agents-dest DIR] [--commands-dest DIR] [--agents-md-source FILE] [--agents-md-dest FILE] [--check-agents-md] [-h|--help]\n"

export function bodyBashCommands(body) {
  const commands = []
  for (const line of body.split(/\r?\n/)) {
    if (BODY_DELEGATION_RE.test(line)) continue
    BODY_COMMAND_RE.lastIndex = 0
    let match
    while ((match = BODY_COMMAND_RE.exec(line)) !== null) {
      const command = match[1].trim()
      if (command && !commands.includes(command)) commands.push(command)
    }
  }
  return commands
}

export function parseFrontmatter(content) {
  const normalized = content.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n")
  if (!normalized.startsWith("---\n")) return [{}, content]
  const end = normalized.indexOf("\n---\n", 3)
  if (end < 0) return [{}, content]
  const fmText = normalized.slice(3, end).trim()
  const body = normalized.slice(end + 4)
  const fm = {}
  const lines = fmText.split("\n")
  let i = 0
  while (i < lines.length) {
    const stripped = lines[i].trim()
    if (!stripped || stripped.startsWith("#")) {
      i += 1
      continue
    }
    const colon = stripped.indexOf(":")
    if (colon >= 0) {
      const key = stripped.slice(0, colon).trim()
      const val = stripped.slice(colon + 1).trim()
      if (val === "|") {
        const continuation = []
        i += 1
        while (i < lines.length) {
          const contLine = lines[i]
          if ((contLine.startsWith(" ") || contLine.startsWith("\t")) && contLine.trim()) {
            continuation.push(contLine.trim())
            i += 1
          } else if (!contLine.trim()) {
            continuation.push("")
            i += 1
          } else {
            break
          }
        }
        fm[key] = continuation.join("\n").trim()
        continue
      }
      fm[key] = val
    }
    i += 1
  }
  return [fm, body]
}

export function frontmatterWriteGuard(content) {
  const normalized = content.replace(/\r\n/g, "\n")
  const end = normalized.indexOf("\n---\n", 3)
  const frontmatter = normalized.startsWith("---\n") && end > 0 ? normalized.slice(0, end) : ""
  const guardMatch = WRITE_GUARD_RE.exec(frontmatter)
  if (guardMatch) return guardMatch[1]
  const matchers = []
  WRITE_HOOK_MATCHER_RE.lastIndex = 0
  let m
  while ((m = WRITE_HOOK_MATCHER_RE.exec(frontmatter)) !== null) {
    matchers.push(m[1])
  }
  const writeTools = new Set(["Write", "Edit", "MultiEdit", "*", ".*", ""])
  const writeHooked =
    frontmatter.includes("PreToolUse") &&
    (matchers.length === 0 ||
      matchers.some((matcher) => matcher.split("|").some((tool) => writeTools.has(tool.trim()))))
  if (writeHooked) {
    throw new Error(
      "frontmatter binds a PreToolUse Write/Edit hook but does not name the story_hook_cli.js guard; " +
        "update WRITE_GUARD_RE and WRITE_GUARD_EDIT_RESOURCES; do not allow edit when a guard is unregistered"
    )
  }
  return null
}

function parseList(val, field) {
  return parseCapabilityList(val, field, SUPPORTED_TOOLS, "OpenCode")
}

export function convertClaudeToOpencode(fm, body, writeGuard = null) {
  if (typeof body !== "string") {
    throw new TypeError("convertClaudeToOpencode requires the agent body string")
  }
  const result = {}
  const name = fm.name || ""
  if ("description" in fm) result.description = fm.description
  result.mode = "subagent"

  const tools = "tools" in fm ? parseList(fm.tools, "tools") : []
  const disallowed = "disallowedTools" in fm ? parseList(fm.disallowedTools, "disallowedTools") : []
  const deniedTools = new Set(disallowed)
  const explicitTools = "tools" in fm
  const baseTools = explicitTools ? new Set(tools) : new Set(SUPPORTED_TOOLS)
  const effectiveTools = new Set([...baseTools].filter((t) => !deniedTools.has(t)))

  // Preserve exact rule order (OpenCode evaluates last matching rule).
  const perm = new Map()
  if (explicitTools) perm.set("*", { action: "*", resource: "*", effect: "deny" })
  for (const [action, sourceTools] of TOOL_PERMISSIONS) {
    if (explicitTools) {
      const allowed = [...sourceTools].some((t) => effectiveTools.has(t))
      perm.set(action, { action, resource: "*", effect: allowed ? "allow" : "deny" })
    } else if ([...sourceTools].every((t) => deniedTools.has(t))) {
      perm.set(action, { action, resource: "*", effect: "deny" })
    }
  }

  const mentionedBash = bodyBashCommands(body)
  if (!effectiveTools.has("Bash") && mentionedBash.length > 0) {
    throw new Error(
      `${name || "<unnamed>"}: agent is not authorized to use Bash, but its body requires running ` +
        mentionedBash.map((c) => `\`${c}\``).join(", ") +
        "; rewrite the body to use the host workspace and Read/Glob/Grep; do not open a shell exception."
    )
  }

  if (writeGuard && perm.get("edit")?.effect === "allow") {
    const resources = WRITE_GUARD_EDIT_RESOURCES[writeGuard]
    if (!resources) {
      throw new Error(`${name || "<unnamed>"}: write guard ${writeGuard} has no registered OpenCode edit path rules`)
    }
    perm.set("edit", { action: "edit", resource: "*", effect: "deny" })
    for (const resource of resources) {
      perm.set(`edit::${resource}`, { action: "edit", resource, effect: "allow" })
    }
  }

  if (perm.size > 0) result.permissions = [...perm.values()]

  if ("maxTurns" in fm) {
    const parsed = Number.parseInt(fm.maxTurns, 10)
    if (Number.isFinite(parsed) && String(parsed) === String(fm.maxTurns).trim()) {
      result.steps = parsed
    }
  }
  return result
}

export function formatFrontmatter(fm) {
  const lines = ["---"]
  for (const [key, value] of Object.entries(fm)) {
    if (key === "permissions") {
      lines.push("permissions:")
      const entries = Array.isArray(value)
        ? value
        : Object.entries(value).map(([action, effect]) => ({ action, resource: "*", effect }))
      for (const { action, resource, effect } of entries) {
        const actionText = action === "*" ? '"*"' : action
        lines.push(`  - action: ${actionText}`)
        lines.push(`    resource: "${resource}"`)
        lines.push(`    effect: ${effect}`)
      }
    } else if (key === "description" && typeof value === "string" && value.includes("\n")) {
      lines.push("description: |")
      for (const descLine of value.split("\n")) {
        lines.push(`  ${descLine}`)
      }
    } else {
      lines.push(`${key}: ${value}`)
    }
  }
  lines.push("---")
  return `${lines.join("\n")}\n`
}

export function replaceClaudePaths(body) {
  const replacements = [
    [".claude/skills/", ".opencode/skills/"],
    [".claude/agents/", ".opencode/agents/"],
    [".claude/hooks/", ".opencode/hooks/"],
    ["~/.claude/", "~/.config/opencode/"],
    ["$HOME/.claude/", "$HOME/.config/opencode/"],
    ["CLAUDE.md", "AGENTS.md"],
  ]
  let out = body
  for (const [oldStr, newStr] of replacements) {
    if (out.includes(oldStr)) out = out.replaceAll(oldStr, newStr)
  }
  return out.replace(/`Agent\(subagent_type:\s*"([A-Za-z0-9_-]+)"\)`/g, "OpenCode subagent `$1`")
}

export function fixPathRulesSection(body) {
  const sectionStart = body.indexOf("## Reference File Path Rules")
  if (sectionStart < 0) return body
  const rootAnchor = body.indexOf("**Determine the project root:**", sectionStart)
  if (rootAnchor < 0) return body
  const readStart = body.indexOf("When reading reference files", rootAnchor)
  if (readStart < 0) return body

  // Locate the section end marker (`Never read bare` or next `\n## `) without backtracking regex.
  const forbidIdx = body.indexOf("Never read bare", readStart)
  let nextHeadingIdx = body.indexOf("\n## ", readStart)
  if (nextHeadingIdx >= 0 && body[nextHeadingIdx - 1] === "\r") nextHeadingIdx -= 1

  let endIdx = -1
  if (forbidIdx >= 0 && (nextHeadingIdx < 0 || forbidIdx < nextHeadingIdx)) {
    endIdx = forbidIdx
    while (endIdx > readStart && /\s/.test(body[endIdx - 1])) endIdx -= 1
  } else if (nextHeadingIdx >= 0) {
    endIdx = nextHeadingIdx
  }
  if (endIdx < 0) return body

  const replacement =
    "When reading reference files, Read the current OpenCode deployment's canonical path directly; do not search with Glob/Grep first:\n" +
    "1. `{project root}/skills/story-setup/references/agent-references/{filename}`\n" +
    "\n" +
    "If a file is missing, report the missing fact; the main session will prompt the author to re-run `/story-setup`. Do not probe other CLI directories."
  return body.slice(0, readStart) + replacement + body.slice(endIdx)
}

export function renderAgents(srcDir = DEFAULT_AGENTS_SOURCE) {
  if (!fs.existsSync(srcDir) || !fs.statSync(srcDir).isDirectory()) {
    throw new Error(`source directory does not exist: ${srcDir}`)
  }
  const sources = fs.readdirSync(srcDir).filter((n) => n.endsWith(".md")).sort()
  if (sources.length === 0) {
    throw new Error(`no agent markdown files found in ${srcDir}`)
  }
  const rendered = {}
  for (const filename of sources) {
    const filePath = path.join(srcDir, filename)
    const stem = path.basename(filename, ".md")
    const content = fs.readFileSync(filePath, "utf8")
    const [fm, body] = parseFrontmatter(content)
    const name = String(fm.name || "").trim()
    const description = String(fm.description || "").trim()
    if (!name) throw new Error(`${filePath}: missing agent name`)
    if (name !== stem || !SAFE_NAME_RE.test(name)) {
      throw new Error(`${filePath}: agent name ${JSON.stringify(name)} must match filename ${JSON.stringify(stem)}`)
    }
    if (!description) throw new Error(`${filePath}: missing agent description`)
    const newFm = convertClaudeToOpencode(fm, body, frontmatterWriteGuard(content))
    let newBody = replaceClaudePaths(body)
    newBody = fixPathRulesSection(newBody)
    const output = `${(formatFrontmatter(newFm) + newBody).replace(/\n+$/, "")}\n`
    if (filename in rendered) throw new Error(`duplicate generated agent filename: ${filename}`)
    rendered[filename] = output
  }
  return rendered
}

export function renderCommands() {
  const rendered = {}
  for (const [name, description, prompt] of COMMANDS) {
    rendered[`${name}.md`] =
      `---\ndescription: ${description}\n---\n\n${prompt}\n\nUser arguments: $ARGUMENTS\n`
  }
  return rendered
}

const SKILL_ROUTING_ALIAS_INTENT = new Map([
  ["/write-long", "write long-form fiction"],
  ["/write-short", "write short fiction"],
  ["/analyze-long", "deconstruct a long work"],
  ["/analyze-short", "deconstruct a short story"],
  ["/scan-long", "scan the long-form market"],
  ["/scan-short", "scan the short-form market"],
  ["/deslop", "remove AI-writing patterns"],
  ["/cover", "create a cover"],
  ["/publish", "prepare publishing metadata"],
  ["/review", "review"],
  ["/import", "import a story"],
  ["/toolbox", "story toolbox"],
  ["/setup", "set up a writing project"],
])
const SKILL_ROUTING_DESCRIPTIONS = new Map([
  ["story-deslop", "Remove AI-writing tells"],
  ["story-cover", "Generate cover art"],
  ["story-review", "Multi-perspective adversarial review"],
  ["story-short-scan", "Short-story market and trend research"],
  ["story", "Toolbox router with automatic intent dispatch"],
  ["story-setup", "Environment setup and one-step deployment of plugins/agents/commands"],
])

function renderSkillRoutingTable(text) {
  const lines = text.split("\n")
  const headerIndex = lines.findIndex((line) => line.trim() === "| Command | Skill | Description |")
  if (headerIndex < 0) return text
  lines[headerIndex] = "| Command / intent | Skill | Description |"
  let index = headerIndex + 1
  if (/^\|[\s-]+\|/.test(lines[index] || "")) {
    lines[index] = "|------|-------|------|"
    index += 1
  }
  for (; index < lines.length && lines[index].startsWith("|"); index += 1) {
    const cells = lines[index].split("|").map((cell) => cell.trim())
    if (cells.length < 5) continue
    let command = cells[1]
    const skill = cells[2]
    const aliasMatch = command.match(/\s`(\/[a-z-]+)`,?\s*$/)
    if (aliasMatch && SKILL_ROUTING_ALIAS_INTENT.has(aliasMatch[1])) {
      const before = command.slice(0, aliasMatch.index).replace(/[,\s]+$/, "")
      command = `${before}, ${SKILL_ROUTING_ALIAS_INTENT.get(aliasMatch[1])}`
    }
    const description = SKILL_ROUTING_DESCRIPTIONS.get(skill) || cells[3]
    lines[index] = `| ${command} | ${skill} | ${description} |`
  }
  return lines.join("\n")
}

export function renderAgentsMd(srcPath = DEFAULT_CLAUDE_TMPL) {
  if (!fs.existsSync(srcPath) || !fs.statSync(srcPath).isFile()) {
    throw new Error(`source template not found: ${srcPath}`)
  }
  const content = fs.readFileSync(srcPath, "utf8")
  let out = replaceClaudePaths(content)
  out = renderSkillRoutingTable(out)
  out = out.replace(/\s*\((?:such as|e\.g\.|like)?\s*auto memory\)/gi, "")
  out = out.replace(/\bhooks\/rules\/agents\b/gi, "plugins/agents/commands")
  out = out.replace(/- `short-stories\/\{Title\}\/setting\.md`, `section-outline\.md`, `draft\.md` — short-story planning and prose\n/, "")
  out = out.replaceAll("character, world and genre settings", "character, world, and genre settings")
  out = out.replaceAll("volume outlines and single-chapter or range outlines", "volume outlines, chapter outlines, and range outlines")
  out = out.replaceAll("foreshadowing list and author/reader timelines", "foreshadowing list, and author/reader timelines")
  out = out.replaceAll("script names, field names or status names", "script names, field names, or status names")
  out = out.replaceAll("remember, change or forget", "remember, change, or forget")
  out = out.replaceAll('preference (for example, "Remember:', 'preference (e.g. "Remember:')
  out = out.replaceAll("After compaction, AGENTS.md is reloaded. Restore this writing context:", "After compaction AGENTS.md is reloaded; restore this writing context:")
  return `${out.replace(/\n+$/, "")}\n`
}

function parseArgs(argv) {
  const result = {
    source: DEFAULT_AGENTS_SOURCE,
    opencodeDir: null,
    agentsDest: null,
    commandsDest: null,
    agentsMdSource: DEFAULT_CLAUDE_TMPL,
    agentsMdDest: null,
    checkAgentsMd: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === "-h" || token === "--help") {
      process.stdout.write(USAGE)
      process.exit(0)
    } else if (token === "--check-agents-md") {
      result.checkAgentsMd = true
    } else if (
      token === "--source" ||
      token === "--opencode-dir" ||
      token === "--agents-dest" ||
      token === "--commands-dest" ||
      token === "--agents-md-source" ||
      token === "--agents-md-dest"
    ) {
      const value = argv[++i]
      if (!value) throw new Error(`${token} requires a path`)
      const map = {
        "--source": "source",
        "--opencode-dir": "opencodeDir",
        "--agents-dest": "agentsDest",
        "--commands-dest": "commandsDest",
        "--agents-md-source": "agentsMdSource",
        "--agents-md-dest": "agentsMdDest",
      }
      result[map[token]] = path.resolve(value)
    } else {
      throw new Error(`unknown argument: ${token}`)
    }
  }
  if (result.opencodeDir) {
    if (!result.agentsDest) result.agentsDest = path.join(result.opencodeDir, "agents")
    if (!result.commandsDest) result.commandsDest = path.join(result.opencodeDir, "commands")
  }
  return result
}

export function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv)
  if (!opts.agentsDest && !opts.commandsDest && !opts.agentsMdDest && !opts.checkAgentsMd) {
    throw new Error("specify --opencode-dir, --agents-dest, --commands-dest, --agents-md-dest, or --check-agents-md")
  }

  // Validate and render every requested artifact before touching any destination.
  const renderedAgents = opts.agentsDest ? renderAgents(opts.source) : null
  const renderedCommands = opts.commandsDest ? renderCommands() : null
  const renderedAgentsMd = opts.agentsMdDest || opts.checkAgentsMd ? renderAgentsMd(opts.agentsMdSource) : null

  if (opts.checkAgentsMd) {
    const target = opts.agentsMdDest || DEFAULT_OPENCODE_AGENTS_TMPL
    if (!fs.existsSync(target) || fs.readFileSync(target, "utf8") !== renderedAgentsMd) {
      throw new Error(`OpenCode AGENTS.md.tmpl is out of sync with ${opts.agentsMdSource}`)
    }
    process.stdout.write(`OK: ${target} is in sync with ${opts.agentsMdSource}\n`)
    return
  }

  if (renderedAgents) {
    publishFiles(renderedAgents, opts.agentsDest)
    process.stdout.write(`Generated ${Object.keys(renderedAgents).length} OpenCode agents in ${opts.agentsDest}\n`)
  }
  if (renderedCommands) {
    publishFiles(renderedCommands, opts.commandsDest)
    process.stdout.write(`Generated ${Object.keys(renderedCommands).length} OpenCode commands in ${opts.commandsDest}\n`)
  }
  if (renderedAgentsMd && opts.agentsMdDest) {
    fs.mkdirSync(path.dirname(opts.agentsMdDest), { recursive: true })
    fs.writeFileSync(opts.agentsMdDest, renderedAgentsMd, "utf8")
    process.stdout.write(`Generated OpenCode AGENTS.md.tmpl at ${opts.agentsMdDest}\n`)
  }
}

if (isMainModule(import.meta.url)) {
  try {
    main()
  } catch (error) {
    process.stderr.write(`generate-opencode-assets: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exit(2)
  }
}
