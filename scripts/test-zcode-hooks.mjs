#!/usr/bin/env node
"use strict"

import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { execFileSync, spawnSync } from "node:child_process"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const HOOKS_SRC = path.join(REPO_ROOT, "skills/story-setup/references/zcode/hooks")
const CORE_SRC = path.join(REPO_ROOT, "skills/story-setup/references/templates/hooks/story_hook_core.js")
const CONTRACT = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "scripts/current-contract.json"), "utf8"))
const CURRENT_AGENTS_VERSION = CONTRACT.agents_version

function mkTmp(prefix) {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)))
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content, "utf8")
}

// The outline must have content (at least 30 non-heading, non-whitespace characters) before the
// prose guard allows writing; an empty file is blocked as an empty outline.
function writeOutline(file) {
  write(file, "# Chapter Outline\nEthan pushes open the old bookshop door on a rainy night and finds his mentor waiting behind the counter.\n")
}

function writeCleanState(book, lastCommitted = 0, revision = 0) {
  write(
    path.join(book, "tracking/_tracking-state.json"),
    JSON.stringify({ schema_version: 4, state_revision: revision, last_committed_chapter: lastCommitted }) + "\n"
  )
  write(path.join(book, "tracking/context.md"), `> Revision: ${revision}\n`)
}

function deployZCodeHooks(root) {
  const dst = path.join(root, ".zcode/hooks")
  fs.mkdirSync(dst, { recursive: true })
  fs.copyFileSync(path.join(HOOKS_SRC, "story_zcode_hook.js"), path.join(dst, "story_zcode_hook.js"))
  fs.copyFileSync(CORE_SRC, path.join(dst, "story_hook_core.js"))
  return path.join(dst, "story_zcode_hook.js")
}

function runHook(hook, event, payload, { cwd, env = {} } = {}) {
  const res = spawnSync(process.execPath, [hook, event], {
    cwd,
    input: typeof payload === "string" ? payload : JSON.stringify(payload),
    encoding: "utf8",
    env: { ...process.env, ...env },
  })
  assert.equal(res.status, 0, `${event} exited ${res.status}: ${res.stderr}`)
  return res.stdout
}

function assertContract(output, expectedEvent, label) {
  assert.ok(output, `${label}: expected non-empty JSON stdout`)
  const obj = JSON.parse(output)
  assert.deepEqual(Object.keys(obj), ["hookSpecificOutput"], `${label}: unexpected top-level keys`)
  const specific = obj.hookSpecificOutput
  const allowed = new Set(["hookEventName", "additionalContext"])
  if (expectedEvent === "PreToolUse") {
    allowed.add("permissionDecision")
    allowed.add("permissionDecisionReason")
    allowed.add("updatedInput")
  }
  for (const key of Object.keys(specific)) {
    assert.ok(allowed.has(key), `${label}: disallowed key ${key} for ${expectedEvent}`)
  }
  assert.equal(specific.hookEventName, expectedEvent, `${label}: hookEventName mismatch`)
  return specific
}

function assertDenied(output, label) {
  const specific = assertContract(output, "PreToolUse", label)
  assert.equal(specific.permissionDecision, "deny", `${label}: expected deny`)
  assert.ok(specific.permissionDecisionReason, `${label}: expected non-empty denial reason`)
  return specific.permissionDecisionReason
}

test("ZCode pre-tool-prose-guard covers outlines, tracking, cwd resolution, cross-volume safety, ApplyPatch, Bash, short, and story-import", () => {
  const root = mkTmp("zcode-guard-")
  try {
    const hook = deployZCodeHooks(root)
    const invoke = (event, payload) =>
      runHook(hook, event, payload, { cwd: root, env: { ZCODE_PROJECT_DIR: root } })

    fs.mkdirSync(path.join(root, "book/manuscript"), { recursive: true })
    fs.mkdirSync(path.join(root, "book/outline"), { recursive: true })
    fs.mkdirSync(path.join(root, "book/settings"), { recursive: true })

    assertDenied(
      invoke("pre-tool-prose-guard", {
        hook_event_name: "PreToolUse",
        tool_name: "Write",
        tool_input: { file_path: "book/manuscript/chapter-001-opening.md" },
      }),
      "long prose without outline"
    )

    writeOutline(path.join(root, "book/outline/chapter-001.md"))
    let reason = assertDenied(
      invoke("pre-tool-prose-guard", {
        tool_name: "Write",
        tool_input: { file_path: "book/manuscript/chapter-001-opening.md" },
      }),
      "long prose with tracking metadata missing"
    )
    assert.match(reason, /_tracking-state\.json is missing/)

    writeCleanState(path.join(root, "book"))
    write(path.join(root, "book/outline/chapter-001.md"), "# Chapter 1 Outline\n## Target emotion\n")
    reason = assertDenied(
      invoke("pre-tool-prose-guard", {
        tool_name: "Write",
        tool_input: { file_path: "book/manuscript/chapter-001-opening.md" },
      }),
      "long prose with an empty outline"
    )
    assert.match(reason, /chapter 1 outline \(book\/outline\/chapter-001\.md\) is empty/)

    writeOutline(path.join(root, "book/outline/chapter-001.md"))
    assert.equal(
      invoke("pre-tool-prose-guard", {
        tool_name: "Write",
        tool_input: { file_path: "book/manuscript/chapter-001-opening.md" },
      }),
      "",
      "long prose with outline"
    )

    // Bare project without scaffolding fails closed; relative targets resolve from hook cwd.
    fs.mkdirSync(path.join(root, "bare/manuscript"), { recursive: true })
    fs.mkdirSync(path.join(root, "cwd-book/manuscript"), { recursive: true })
    fs.mkdirSync(path.join(root, "cwd-book/outline"), { recursive: true })
    assertDenied(
      invoke("pre-tool-prose-guard", {
        tool_name: "Write",
        tool_input: { file_path: "bare/manuscript/chapter-1-first.md" },
      }),
      "bare long project without scaffolding"
    )

    const relPayload = {
      cwd: path.resolve(root, "cwd-book"),
      tool_name: "Write",
      tool_input: { file_path: "manuscript/chapter-8-relative.md" },
    }
    assert.match(
      assertDenied(invoke("pre-tool-prose-guard", relPayload), "relative prose target from hook cwd"),
      /cwd-book\/outline/
    )
    writeOutline(path.join(root, "cwd-book/outline/chapter-008.md"))
    assertDenied(invoke("pre-tool-prose-guard", relPayload), "relative prose target without tracking metadata")
    writeCleanState(path.join(root, "cwd-book"), 7)
    assert.equal(invoke("pre-tool-prose-guard", relPayload), "", "relative prose target with cwd-local outline")

    // Existing prose rewrite: corrupt state still hard-denies; manual context.md mismatch emits non-blocking advisory.
    write(path.join(root, "book/manuscript/chapter-009-existing.md"), "")
    write(path.join(root, "book/tracking/_tracking-state.json"), "{corrupt-json\n")
    reason = assertDenied(
      invoke("pre-tool-prose-guard", {
        tool_name: "Write",
        tool_input: { file_path: "book/manuscript/chapter-009-existing.md" },
      }),
      "existing prose rewrite with corrupt tracking state"
    )
    assert.match(reason, /cannot be parsed/)

    write(
      path.join(root, "book/tracking/_tracking-state.json"),
      JSON.stringify({ schema_version: 4, state_revision: 1, last_committed_chapter: 0 }) + "\n"
    )
    let softSpec = assertContract(
      invoke("pre-tool-prose-guard", {
        tool_name: "Write",
        tool_input: { file_path: "book/manuscript/chapter-009-existing.md" },
      }),
      "PreToolUse",
      "existing prose rewrite with mismatched derived state (soft advisory)"
    )
    assert.equal(softSpec.permissionDecision, undefined)
    assert.match(softSpec.additionalContext, /Pre-write prose reminder/)
    assert.match(softSpec.additionalContext, /state_revision/)
    writeCleanState(path.join(root, "book"), 1)

    // Prior-chapter toxic prose & chapter jump emit strict-schema non-blocking PreToolUse additionalContext.
    write(path.join(root, "book/manuscript/chapter-001-old.md"), "# Chapter 1\nHis voice was low, yet it carried weight.\nHis tone was low, yet it filled the room.\n")
    writeOutline(path.join(root, "book/outline/chapter-002.md"))
    softSpec = assertContract(
      invoke("pre-tool-prose-guard", {
        tool_name: "Write",
        tool_input: { file_path: "book/manuscript/chapter-002-new.md" },
      }),
      "PreToolUse",
      "prior-chapter toxic prose soft advisory"
    )
    assert.equal(softSpec.permissionDecision, undefined)
    assert.match(softSpec.additionalContext, /possible AI-tell soft matches/)
    fs.unlinkSync(path.join(root, "book/outline/chapter-002.md"))

    writeOutline(path.join(root, "book/outline/chapter-005.md"))
    softSpec = assertContract(
      invoke("pre-tool-prose-guard", {
        tool_name: "Write",
        tool_input: { file_path: "book/manuscript/chapter-005-jump.md" },
      }),
      "PreToolUse",
      "out-of-order chapter jump soft advisory"
    )
    assert.equal(softSpec.permissionDecision, undefined)
    assert.match(softSpec.additionalContext, /intentionally skipped a chapter/)
    writeCleanState(path.join(root, "book"))

    // Windows cross-volume safety for isPathInside.
    const mod = require(path.join(HOOKS_SRC, "story_zcode_hook.js"))
    assert.equal(mod.isPathInside("C:\\repo", "D:\\elsewhere", path.win32), false)
    assert.equal(mod.isPathInside("C:\\repo", "C:\\repo\\..draft", path.win32), true)
    assert.equal(mod.isPathInside("C:\\repo", "C:\\repo\\sub", path.win32), true)

    // ApplyPatch and Bash write vs read-only mention.
    assertDenied(
      invoke("pre-tool-prose-guard", {
        tool_name: "ApplyPatch",
        tool_input: { patch: "*** Begin Patch\n*** Add File: book/manuscript/chapter-002-new.md\n+Prose.\n*** End Patch" },
      }),
      "ApplyPatch prose without outline"
    )
    assertDenied(
      invoke("pre-tool-prose-guard", {
        tool_name: "Bash",
        tool_input: { command: "echo x | tee book/manuscript/chapter-003-command.md" },
      }),
      "Bash prose write without outline"
    )
    assert.equal(
      invoke("pre-tool-prose-guard", {
        tool_name: "Bash",
        tool_input: { command: "grep -n book/manuscript/chapter-003-command.md notes.md" },
      }),
      "",
      "Bash mention without write"
    )

    // Short prose.
    write(path.join(root, "short/setting.md"), "")
    assertDenied(
      invoke("pre-tool-prose-guard", {
        tool_name: "Write",
        tool_input: { file_path: "short/draft.md" },
      }),
      "short prose without outline"
    )
    write(path.join(root, "short/section-outline.md"), "")
    assert.equal(
      invoke("pre-tool-prose-guard", {
        tool_name: "Write",
        tool_input: { file_path: "short/draft.md" },
      }),
      "",
      "short prose with outline"
    )

    // story-import migration window vs post-init tracking guard.
    fs.mkdirSync(path.join(root, "impbook/manuscript"), { recursive: true })
    fs.mkdirSync(path.join(root, "deconstructions/impbook"), { recursive: true })
    assert.equal(
      invoke("pre-tool-prose-guard", {
        tool_name: "Write",
        tool_input: { file_path: "impbook/manuscript/chapter-1-import.md" },
      }),
      "",
      "story-import long migration"
    )
    writeOutline(path.join(root, "impbook/outline/chapter-002.md"))
    write(path.join(root, "impbook/tracking/_tracking-state.json"), "{corrupt-json\n")
    write(path.join(root, "impbook/tracking/context.md"), "> Revision: 0\n")
    assertDenied(
      invoke("pre-tool-prose-guard", {
        tool_name: "Write",
        tool_input: { file_path: "impbook/manuscript/chapter-2-import.md" },
      }),
      "imported project must not permanently bypass corrupt tracking guard"
    )
    write(
      path.join(root, "impbook/tracking/_tracking-state.json"),
      JSON.stringify({ schema_version: 4, state_revision: 1, last_committed_chapter: 1 }) + "\n"
    )
    softSpec = assertContract(
      invoke("pre-tool-prose-guard", {
        tool_name: "Write",
        tool_input: { file_path: "impbook/manuscript/chapter-2-import.md" },
      }),
      "PreToolUse",
      "imported project manual context mismatch emits soft advisory"
    )
    assert.equal(softSpec.permissionDecision, undefined)
    assert.match(softSpec.additionalContext, /state_revision/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("ZCode post-tool-prose-check, session-start (context, agents_version staleness, continuity), commit advisory, fail-open, and self-location", () => {
  const tmp = mkTmp("zcode-session-")
  const root = path.join(tmp, "project")
  try {
    const hook = deployZCodeHooks(root)
    const invoke = (event, payload) =>
      runHook(hook, event, payload, { cwd: root, env: { ZCODE_PROJECT_DIR: root } })

    fs.mkdirSync(path.join(root, "book/manuscript"), { recursive: true })
    fs.mkdirSync(path.join(root, "book/outline"), { recursive: true })
    fs.mkdirSync(path.join(root, "book/settings"), { recursive: true })
    write(path.join(root, "short/setting.md"), "")
    write(path.join(root, "short/section-outline.md"), "")

    // post-tool-prose-check (Write + Bash).
    write(path.join(root, "short/draft.md"), "This draft has a TODO and the last sentence is cut off")
    let specific = assertContract(
      invoke("post-tool-prose-check", {
        hook_event_name: "PostToolUse",
        tool_name: "Write",
        tool_input: { file_path: "short/draft.md" },
      }),
      "PostToolUse",
      "post-write prose check"
    )
    assert.match(specific.additionalContext, /placeholder marker/)
    assert.match(specific.additionalContext, /possible truncation/)

    write(path.join(root, "short/draft.md"), "Command-written draft TODO.")
    specific = assertContract(
      invoke("post-tool-prose-check", {
        hook_event_name: "PostToolUse",
        tool_name: "Bash",
        tool_input: { command: "cat input.txt > short/draft.md" },
      }),
      "PostToolUse",
      "post-bash prose check"
    )
    assert.match(specific.additionalContext, /placeholder marker/)

    // session-start: stale agents_version warning.
    write(
      path.join(root, ".story-deployed"),
      [
        `agents_version: ${CURRENT_AGENTS_VERSION - 1}`,
        "setup_skill_version: 1.2.9",
        "target_cli: zcode",
        "resolver_strategy: project-local-skill-reference",
        "references_dir: .zcode/skills/story-setup/references/agent-references",
        "",
      ].join("\n")
    )
    write(path.join(root, ".active-book"), "book\n")
    write(path.join(root, "book/tracking/context.md"), "# Writing Progress\n")
    specific = assertContract(
      invoke("session-start", { hook_event_name: "SessionStart", source: "compact" }),
      "SessionStart",
      "session start stale agents_version"
    )
    assert.match(specific.additionalContext, /Active book/)
    assert.match(specific.additionalContext, new RegExp(`is older than v${CURRENT_AGENTS_VERSION}`))
    assert.match(specific.additionalContext, /\$story-setup/)

    // session-start: future agents_version downgrade warning.
    write(
      path.join(root, ".story-deployed"),
      `agents_version: ${CURRENT_AGENTS_VERSION + 1}\ntarget_cli: zcode\n`
    )
    specific = assertContract(
      invoke("session-start", { hook_event_name: "SessionStart", source: "resume" }),
      "SessionStart",
      "session start future agents_version"
    )
    assert.match(specific.additionalContext, new RegExp(`is newer than this hook supports \\(v${CURRENT_AGENTS_VERSION}\\)`))
    assert.match(specific.additionalContext, /Do not downgrade/)

    // session-start: missing numeric agents_version warning.
    write(path.join(root, ".story-deployed"), "target_cli: zcode\n")
    specific = assertContract(
      invoke("session-start", { hook_event_name: "SessionStart", source: "resume" }),
      "SessionStart",
      "session start missing numeric agents_version"
    )
    assert.match(specific.additionalContext, /missing a numeric agents_version/)

    // session-start: current agents_version stays silent on version check.
    write(
      path.join(root, ".story-deployed"),
      `agents_version: ${CURRENT_AGENTS_VERSION}\ntarget_cli: zcode\n`
    )
    specific = assertContract(
      invoke("session-start", { hook_event_name: "SessionStart", source: "resume" }),
      "SessionStart",
      "session start current agents_version"
    )
    assert.ok(!specific.additionalContext.includes(`is older than v${CURRENT_AGENTS_VERSION}`))
    assert.ok(!specific.additionalContext.includes("is newer than this hook"))
    assert.ok(!specific.additionalContext.includes("missing a numeric agents_version"))

    // session-start: tracking revision mismatch.
    write(
      path.join(root, "book/tracking/_tracking-state.json"),
      JSON.stringify({ schema_version: 4, state_revision: 1, last_committed_chapter: 0 }) + "\n"
    )
    specific = assertContract(
      invoke("session-start", { hook_event_name: "SessionStart", source: "resume" }),
      "SessionStart",
      "session tracking mismatch warning"
    )
    assert.match(specific.additionalContext, /state_revision/)
    writeCleanState(path.join(root, "book"))

    // session-start: continuity (stale context via fs.utimesSync instead of sleep 2 + duplicate titles).
    const ctxFile = path.join(root, "book/tracking/context.md")
    write(ctxFile, "# Old Context\n")
    const oldTime = new Date(Date.now() - 10_000)
    fs.utimesSync(ctxFile, oldTime, oldTime)
    write(path.join(root, "book/manuscript/chapter-001-clash.md"), "# Chapter 1\nProse.\n")
    write(path.join(root, "book/manuscript/chapter-002-clash.md"), "# Chapter 2\nProse.\n")
    specific = assertContract(
      invoke("session-start", { hook_event_name: "SessionStart", source: "resume" }),
      "SessionStart",
      "session continuity"
    )
    assert.match(specific.additionalContext, /tracking\/context\.md is older/)
    assert.match(specific.additionalContext, /share the title "clash"/)

    // pre-tool-commit-advisory.
    execFileSync("git", ["-C", root, "init", "-q"])
    execFileSync("git", ["-C", root, "config", "user.email", "zcode-hook@example.invalid"])
    execFileSync("git", ["-C", root, "config", "user.name", "zcode-hook-test"])
    write(path.join(root, "book/manuscript/chapter-010-stats.md"), "Age: 18\n")
    execFileSync("git", ["-C", root, "add", path.join(root, "book/manuscript/chapter-010-stats.md")])
    specific = assertContract(
      invoke("pre-tool-commit-advisory", {
        tool_name: "Bash",
        tool_input: { command: "git -C . commit -m test" },
      }),
      "PreToolUse",
      "commit advisory"
    )
    assert.match(specific.additionalContext, /prose hard-codes character attributes/)
    assert.equal(
      invoke("pre-tool-commit-advisory", {
        tool_name: "Bash",
        tool_input: { command: "echo git commit docs" },
      }),
      "",
      "non-commit command"
    )

    // malformed input fail-open.
    assert.equal(
      runHook(hook, "pre-tool-prose-guard", "not-json", { cwd: root, env: { ZCODE_PROJECT_DIR: root } }),
      "",
      "malformed input fail-open"
    )

    // deployed __dirname self-location with env vars unset and unrelated cwd.
    writeOutline(path.join(root, "book/outline/chapter-008.md"))
    writeCleanState(path.join(root, "book"), 7)
    const cleanEnv = { ...process.env }
    delete cleanEnv.ZCODE_PROJECT_DIR
    delete cleanEnv.CLAUDE_PROJECT_DIR
    const selfRes = spawnSync(process.execPath, [hook, "pre-tool-prose-guard"], {
      cwd: tmp,
      input: JSON.stringify({ tool_name: "Write", tool_input: { file_path: "book/manuscript/chapter-8-self.md" } }),
      encoding: "utf8",
      env: cleanEnv,
    })
    assert.equal(selfRes.status, 0, selfRes.stderr)
    assert.equal(selfRes.stdout, "", "deployed __dirname self-location")

    // direct plugin execution from repo (no sibling story_hook_core.js -> falls back to ../../templates/hooks/).
    const pluginHook = path.join(HOOKS_SRC, "story_zcode_hook.js")
    const pluginOut = runHook(
      pluginHook,
      "pre-tool-prose-guard",
      { tool_name: "Write", tool_input: { file_path: "book/manuscript/chapter-99-no-outline.md" } },
      { cwd: root, env: { ZCODE_PROJECT_DIR: root } }
    )
    assert.match(pluginOut, /permissionDecision.*deny/)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
