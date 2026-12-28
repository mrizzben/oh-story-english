#!/usr/bin/env node
"use strict"

import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import process from "node:process"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const source = path.join(repo, "skills/story-setup/references/antigravity/hooks")
const coreSource = path.join(repo, "skills/story-setup/references/templates/hooks/story_hook_core.js")
const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "oh story hook-"))
const hookDir = path.join(fixture, ".agents/hooks")
const artifact = path.join(fixture, ".antigravity-artifacts")
const hook = path.join(hookDir, "story_antigravity_hook.js")

function write(relative, content) {
  const file = path.join(fixture, relative)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content, "utf8")
  return file
}

const events = {
  "pre-tool-use": "PreToolUse",
  "post-tool-use": "PostToolUse",
  "pre-invocation": "PreInvocation",
  stop: "Stop",
}

function invoke(event, input, shell = false) {
  const registered = JSON.parse(fs.readFileSync(path.join(fixture, ".agents/hooks.json"), "utf8"))
  const entries = registered["oh-story"][events[event]]
  assert.equal(entries.length, 1, `${event}: expected one registered entry`)
  const entry = entries[0]
  if (entry.matcher && input.toolCall?.name) {
    assert.ok(new RegExp(entry.matcher).test(input.toolCall.name), `${event}: tool is not routed`)
  }
  const handlers = entry.hooks || [entry]
  assert.equal(handlers.length, 1, `${event}: expected one registered handler`)
  const { command } = handlers[0]
  // Test the registered command through a shell and with quotes preserved in argv.
  // Literal splitting probes compatibility; it does not model the IDE's parser.
  const [program, ...args] = command.trim().split(/\s+/)
  const result = spawnSync(shell ? command : program, shell ? [] : args, {
    shell,
    cwd: path.join(fixture, ".agents"),
    input: JSON.stringify({
      conversationId: "fixture-conversation",
      workspacePaths: [fixture],
      artifactDirectoryPath: artifact,
      ...input,
    }),
    encoding: "utf8",
  })
  assert.equal(result.status, 0, `${event} failed: ${result.stderr}`)
  assert.doesNotThrow(() => JSON.parse(result.stdout), `${event} emitted invalid JSON: ${result.stdout}`)
  return { raw: result.stdout, value: JSON.parse(result.stdout) }
}

try {
  fs.mkdirSync(hookDir, { recursive: true })
  fs.mkdirSync(artifact, { recursive: true })
  fs.copyFileSync(path.join(source, "story_antigravity_hook.js"), hook)
  fs.copyFileSync(coreSource, path.join(hookDir, "story_hook_core.js"))
  fs.copyFileSync(path.join(source, "hooks.json"), path.join(fixture, ".agents/hooks.json"))

  // All four registered commands must launch in a project path containing spaces,
  // both through the OS shell and literal argv dispatch.
  for (const shell of [false, true]) {
    assert.deepEqual(invoke("pre-tool-use", {
      toolCall: { name: "write_to_file", args: { TargetFile: "notes.md" } },
    }, shell).value, { decision: "allow" })
    assert.equal(invoke("post-tool-use", {}, shell).raw, "{}")
    assert.deepEqual(invoke("pre-invocation", { invocationNum: 1 }, shell).value, {})
    assert.deepEqual(invoke("stop", { fullyIdle: true, terminationReason: "model_stop" }, shell).value,
      { decision: "stop" })
  }

  write("short-story/setting.md", "# Setting\n")
  const shortProse = path.join(fixture, "short-story/draft.md")
  let response = invoke("pre-tool-use", {
    toolCall: { name: "write_to_file", args: { TargetFile: shortProse } },
  }).value
  assert.equal(response.decision, "deny")
  assert.match(response.reason, /section-outline/)

  response = invoke("pre-tool-use", {
    toolCall: { name: "write_file", args: { Path: shortProse } },
  }).value
  assert.equal(response.decision, "deny", "oneharness write_file with Path must also be guarded")
  assert.match(response.reason, /section-outline/)

  response = invoke("pre-tool-use", {
    toolCall: { name: "edit_file", args: { Path: shortProse } },
  }).value
  assert.equal(response.decision, "deny", "oneharness edit_file with Path must also be guarded")
  assert.match(response.reason, /section-outline/)

  write("short-story/section-outline.md", "# Section Outline\n")
  response = invoke("pre-tool-use", {
    toolCall: { name: "write_to_file", args: { TargetFile: "short-story/draft.md" } },
  }).value
  assert.deepEqual(response, { decision: "allow" })
  response = invoke("pre-tool-use", {
    toolCall: { name: "write_file", args: { Path: "short-story/draft.md" } },
  }).value
  assert.deepEqual(response, { decision: "allow" })

  write("other-short/setting.md", "# Setting\n")
  response = invoke("pre-tool-use", {
    toolCall: {
      name: "run_command",
      args: { CommandLine: "printf draft > \"other-short/draft.md\"", Cwd: fixture },
    },
  }).value
  assert.equal(response.decision, "deny")
  assert.match(response.reason, /other-short.*section-outline/s)

  write("notes.md", "hello\n")
  response = invoke("pre-tool-use", {
    toolCall: { name: "replace_file_content", args: { TargetFile: "notes.md" } },
  }).value
  assert.deepEqual(response, { decision: "allow" })

  write("short-story/draft.md", "# Title\n\nThe story ends in the next chapter")
  let post = invoke("post-tool-use", {
    toolCall: { name: "write_to_file", args: { TargetFile: "short-story/draft.md" } },
  })
  assert.equal(post.raw, "{}", "PostToolUse must emit exactly {}")
  const pending = path.join(artifact, "oh-story-pending.json")
  assert.ok(fs.existsSync(pending), "PostToolUse must persist pending findings")
  post = invoke("post-tool-use", {
    toolCall: { name: "run_command", args: { CommandLine: "printf draft > \"short-story/draft.md\"", Cwd: fixture } },
  })
  assert.equal(post.raw, "{}", "run_command PostToolUse must also emit exactly {}")

  response = invoke("pre-invocation", { invocationNum: 1 }).value
  assert.ok(Array.isArray(response.injectSteps) && response.injectSteps.length === 1)
  assert.match(response.injectSteps[0].ephemeralMessage, /\[oh-story deterministic prose check\]/)
  assert.match(response.injectSteps[0].ephemeralMessage, /possible truncation|metadata leak|AI-tell/)

  response = invoke("stop", { fullyIdle: false, terminationReason: "model_stop" }).value
  assert.equal(response.decision, "stop", "Stop must not continue while background work is active")
  response = invoke("stop", { fullyIdle: true, terminationReason: "error" }).value
  assert.equal(response.decision, "stop", "Stop must not continue an error termination")
  response = invoke("stop", { fullyIdle: true, terminationReason: "model_stop" }).value
  assert.equal(response.decision, "continue")
  response = invoke("stop", { fullyIdle: true, terminationReason: "model_stop" }).value
  assert.equal(response.decision, "stop", "Stop may force at most one continuation")

  // Antigravity CLI (oneharness) emits write_file/edit_file with Path and Stop terminationReason "NO_TOOL_CALL".
  post = invoke("post-tool-use", {
    toolCall: { name: "write_file", args: { Path: "short-story/draft.md" } },
  })
  assert.equal(post.raw, "{}")
  assert.ok(fs.existsSync(pending), "write_file PostToolUse must persist pending findings")
  response = invoke("stop", { fullyIdle: true, terminationReason: "NO_TOOL_CALL" }).value
  assert.equal(response.decision, "continue", "Stop must continue on Antigravity NO_TOOL_CALL termination")
  response = invoke("stop", { fullyIdle: true, terminationReason: "NO_TOOL_CALL" }).value
  assert.equal(response.decision, "stop", "NO_TOOL_CALL continuation must also be bounded to once")

  const clean = "Rain fell on the old tiles while water ran down the stone steps and a cart rattled past the gate. ".repeat(4)
  write("short-story/draft.md", `# Title\n\n${clean}\n`)
  post = invoke("post-tool-use", {
    toolCall: { name: "edit_file", args: { Path: "short-story/draft.md" } },
  })
  assert.equal(post.raw, "{}")
  assert.ok(!fs.existsSync(pending), "clean edit_file rewrite must clear pending findings")
  assert.deepEqual(invoke("pre-invocation", { invocationNum: 1 }).value, {})

  // Stylistic-only findings (toxic phrases, >=200B, 0 degeneration): PreInvocation still reminds, Stop does NOT force continue.
  write(
    "short-story/draft.md",
    `# Title\n\n${clean}\nHis voice was low, yet it carried weight.\nHis tone was low, yet it filled the room.\nHe closed the door.\n`
  )
  post = invoke("post-tool-use", {
    toolCall: { name: "write_file", args: { Path: "short-story/draft.md" } },
  })
  assert.equal(post.raw, "{}")
  assert.ok(fs.existsSync(pending), "stylistic findings must still surface on PreInvocation")
  response = invoke("pre-invocation", { invocationNum: 1 }).value
  assert.match(response.injectSteps[0].ephemeralMessage, /voice-contrast/)
  response = invoke("stop", { fullyIdle: true, terminationReason: "model_stop" }).value
  assert.equal(response.decision, "stop", "Stop must NOT force continue on stylistic-only findings")
  // Clean up pending before next assertions.
  write("short-story/draft.md", `# Title\n\n${clean}\n`)
  invoke("post-tool-use", { toolCall: { name: "edit_file", args: { Path: "short-story/draft.md" } } })

  // Long prose pre-tool-use: corrupt state still hard-denies; prior-chapter toxic / chapter jump / manual revision emit allow+reason.
  const longOutline = "# Chapter Outline\nEthan pushes open the old bookshop door on a rainy night and finds his mentor waiting behind the counter.\n"
  write("long-soft/outline/chapter-2.md", longOutline)
  write("long-soft/outline/chapter-5.md", longOutline)
  write("long-soft/manuscript/chapter-1-old.md", "# Chapter 1\nHis voice was low, yet it carried weight.\nHis tone was low, yet it filled the room.\n")
  write("long-soft/tracking/_tracking-state.json", "{corrupt-json\n")
  response = invoke("pre-tool-use", {
    toolCall: { name: "write_file", args: { Path: "long-soft/manuscript/chapter-2-new.md" } },
  }).value
  assert.equal(response.decision, "deny", "corrupt _tracking-state.json must still hard-deny")
  assert.match(response.reason, /cannot be parsed/)

  write("long-soft/tracking/_tracking-state.json", JSON.stringify({ schema_version: 4, state_revision: 1, last_committed_chapter: 1 }))
  write("long-soft/tracking/context.md", "> Revision: 0\n")
  response = invoke("pre-tool-use", {
    toolCall: { name: "write_file", args: { Path: "long-soft/manuscript/chapter-2-new.md" } },
  }).value
  assert.equal(response.decision, "allow", "soft gates must allow write with advisory reason")
  assert.match(response.reason, /Pre-write prose reminder/)
  assert.match(response.reason, /state_revision/)
  assert.match(response.reason, /voice-contrast/)

  write("long-soft/tracking/context.md", "> Revision: 1\n")
  response = invoke("pre-tool-use", {
    toolCall: { name: "write_file", args: { Path: "long-soft/manuscript/chapter-5-jump.md" } },
  }).value
  assert.equal(response.decision, "allow", "out-of-order chapter jump must allow write with advisory reason")
  assert.match(response.reason, /intentionally skipped a chapter/)

  const currentAgentsVer = JSON.parse(
    fs.readFileSync(path.join(repo, "scripts/current-contract.json"), "utf8")
  ).agents_version
  write(".story-deployed", "agents_version: 26\ntarget_cli: antigravity\n")
  write(".active-book", "long-book\n")
  write("long-book/settings/world.md", "# World\n")
  write("long-book/tracking/context.md", "# Writing Progress\n")
  response = invoke("pre-invocation", { invocationNum: 0, initialNumSteps: 1 }).value
  assert.ok(Array.isArray(response.injectSteps))
  const staleMsg = response.injectSteps.map((item) => item.ephemeralMessage).join("\n")
  assert.match(staleMsg, /Active book: long-book/)
  assert.match(staleMsg, new RegExp(`agents_version=26 is older than v${currentAgentsVer}`))

  write(".story-deployed", `agents_version: ${currentAgentsVer + 1}\ntarget_cli: antigravity\n`)
  const futureMsg = invoke("pre-invocation", { invocationNum: 0, initialNumSteps: 1 }).value.injectSteps
    .map((item) => item.ephemeralMessage)
    .join("\n")
  assert.match(futureMsg, new RegExp(`is newer than this hook supports \\(v${currentAgentsVer}\\)`))
  assert.match(futureMsg, /Do not downgrade/)

  write(".story-deployed", `agents_version: ${currentAgentsVer}\ntarget_cli: antigravity\n`)
  const currentMsg = invoke("pre-invocation", { invocationNum: 0, initialNumSteps: 1 }).value.injectSteps
    .map((item) => item.ephemeralMessage)
    .join("\n")
  assert.match(currentMsg, /Active book: long-book/)
  assert.ok(!currentMsg.includes(`is older than v${currentAgentsVer}`))
  assert.ok(!currentMsg.includes("is newer than this hook"))
  assert.deepEqual(
    invoke("pre-invocation", { invocationNum: 0, initialNumSteps: 6 }).value,
    {},
    "subsequent turns (initialNumSteps > 1) must not re-inject session startup context",
  )

  const git = (args) => spawnSync("git", args, { cwd: fixture, encoding: "utf8" })
  assert.equal(git(["init", "-q"]).status, 0)
  write("long-book/settings/characters/hero.md", "# Hero\n\nAge: 20\n")
  assert.equal(git(["add", "."]).status, 0)
  response = invoke("pre-tool-use", {
    toolCall: { name: "run_command", args: { CommandLine: "git commit -m fixture", Cwd: fixture } },
  }).value
  assert.equal(response.decision, "allow")
  assert.match(response.reason, /Story Commit Warnings/)

  post = invoke("post-tool-use", { error: "fixture failure" })
  assert.equal(post.raw, "{}")
  process.stdout.write("Antigravity hook contract tests passed.\n")
} finally {
  fs.rmSync(fixture, { recursive: true, force: true })
}
