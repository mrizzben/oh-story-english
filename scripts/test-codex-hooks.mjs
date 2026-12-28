#!/usr/bin/env node
"use strict"

import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import childProcess, { execFileSync, spawnSync } from "node:child_process"
import { createRequire, syncBuiltinESMExports } from "node:module"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const HOOKS_SRC = path.join(REPO_ROOT, "skills/story-setup/references/codex/hooks")
const CORE_SRC = path.join(REPO_ROOT, "skills/story-setup/references/templates/hooks/story_hook_core.js")

function mkTmp(prefix) {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)))
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content, "utf8")
}

function writeOutline(file) {
  write(file, "# Chapter Outline\nEthan pushes open the old bookshop door on a rainy night and finds his mentor waiting behind the counter.\n")
}

function writeCleanState(book, lastCommitted = 0) {
  write(
    path.join(book, "tracking/_tracking-state.json"),
    JSON.stringify({ schema_version: 4, state_revision: 0, last_committed_chapter: lastCommitted }) + "\n"
  )
  write(path.join(book, "tracking/context.md"), "> Revision: 0\n")
}

function deployCodexHooks(root) {
  const dst = path.join(root, ".codex/hooks")
  fs.mkdirSync(dst, { recursive: true })
  for (const name of ["story_codex_hook.js", "run-story-hook.sh", "run-story-hook.cmd"]) {
    fs.copyFileSync(path.join(HOOKS_SRC, name), path.join(dst, name))
  }
  fs.copyFileSync(CORE_SRC, path.join(dst, "story_hook_core.js"))
  fs.copyFileSync(path.join(HOOKS_SRC, "hooks.json"), path.join(root, ".codex/hooks.json"))
  fs.chmodSync(path.join(dst, "run-story-hook.sh"), 0o755)
  fs.chmodSync(path.join(dst, "story_codex_hook.js"), 0o755)
  return path.join(dst, "story_codex_hook.js")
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

function assertDenied(raw, label) {
  const obj = JSON.parse(raw)
  assert.equal(obj.hookSpecificOutput?.hookEventName, "PreToolUse", label)
  assert.equal(obj.hookSpecificOutput?.permissionDecision, "deny", label)
  assert.ok(obj.hookSpecificOutput?.permissionDecisionReason, label)
  return obj.hookSpecificOutput.permissionDecisionReason
}

test("Codex pre-tool-prose-guard, commit advisory, session-start, compact, and stop sweep", () => {
  const root = mkTmp("codex-hook-test-")
  try {
    const hook = deployCodexHooks(root)
    execFileSync("git", ["-C", root, "init", "-q"])
    execFileSync("git", ["-C", root, "config", "user.email", "codex-hook@example.invalid"])
    execFileSync("git", ["-C", root, "config", "user.name", "codex-hook-test"])
    const invoke = (event, payload) => runHook(hook, event, payload, { cwd: root, env: { CODEX_PROJECT_DIR: root } })

    fs.mkdirSync(path.join(root, "book/manuscript"), { recursive: true })
    fs.mkdirSync(path.join(root, "book/outline"), { recursive: true })
    fs.mkdirSync(path.join(root, "book/settings"), { recursive: true })

    // Missing outline.
    let reason = assertDenied(
      invoke("pre-tool-prose-guard", { tool_name: "Bash", tool_input: { command: "cat > book/manuscript/chapter-001-opening.md <<EOF\nProse.\nEOF" } }),
      "long prose without outline"
    )
    assert.match(reason, /chapter-001\.md/)

    // Unexpanded shell var.
    reason = assertDenied(
      invoke("pre-tool-prose-guard", { tool_name: "Bash", tool_input: { command: 'PROJ=$PWD/book; cat > "$PROJ/manuscript/chapter-001-opening.md" <<EOF\nProse.\nEOF' } }),
      "unexpanded shell var"
    )
    assert.match(reason, /unexpanded shell variable/)
    assert.ok(!reason.includes("missing an outline"))

    // Missing tracking state.
    writeOutline(path.join(root, "book/outline/chapter-001.md"))
    reason = assertDenied(
      invoke("pre-tool-prose-guard", { tool_name: "Bash", tool_input: { command: "cat > book/manuscript/chapter-001-opening.md <<EOF\nProse.\nEOF" } }),
      "missing tracking state"
    )
    assert.match(reason, /_tracking-state\.json is missing/)

    // Empty outline.
    writeCleanState(path.join(root, "book"))
    write(path.join(root, "book/outline/chapter-001.md"), "# Chapter 1 Outline\n## Target emotion\n")
    reason = assertDenied(
      invoke("pre-tool-prose-guard", { tool_name: "Bash", tool_input: { command: "cat > book/manuscript/chapter-001-opening.md <<EOF\nProse.\nEOF" } }),
      "empty outline"
    )
    assert.match(reason, /chapter 1 outline \(book\/outline\/chapter-001\.md\) is empty/)

    // Valid outline + state allows.
    writeOutline(path.join(root, "book/outline/chapter-001.md"))
    assert.equal(
      invoke("pre-tool-prose-guard", { tool_name: "Bash", tool_input: { command: "cat > book/manuscript/chapter-001-opening.md <<EOF\nProse.\nEOF" } }),
      ""
    )

    // Bare project & relative target from hook cwd.
    fs.mkdirSync(path.join(root, "bare/manuscript"), { recursive: true })
    fs.mkdirSync(path.join(root, "cwd-book/manuscript"), { recursive: true })
    fs.mkdirSync(path.join(root, "cwd-book/outline"), { recursive: true })
    assertDenied(invoke("pre-tool-prose-guard", { tool_name: "Write", tool_input: { file_path: "bare/manuscript/chapter-1-first.md" } }), "bare project")

    const relPayload = { cwd: path.join(root, "cwd-book"), tool_name: "Write", tool_input: { file_path: "manuscript/chapter-8-relative.md" } }
    assert.match(assertDenied(invoke("pre-tool-prose-guard", relPayload), "relative cwd"), /cwd-book\/outline/)
    writeOutline(path.join(root, "cwd-book/outline/chapter-008.md"))
    assertDenied(invoke("pre-tool-prose-guard", relPayload), "relative cwd missing tracking")
    writeCleanState(path.join(root, "cwd-book"), 7)
    assert.equal(invoke("pre-tool-prose-guard", relPayload), "")

    // apply_patch, existing rewrite, corrupt state (HARD) vs mismatch/jump/prior-toxic (SOFT).
    assertDenied(
      invoke("pre-tool-prose-guard", { tool_name: "apply_patch", tool_input: { command: "*** Begin Patch\n*** Add File: book/manuscript/chapter-002-new.md\n+Prose.\n*** End Patch\n" } }),
      "apply_patch missing outline"
    )
    write(path.join(root, "book/manuscript/chapter-009-existing.md"), "")
    assert.equal(invoke("pre-tool-prose-guard", { tool_name: "Write", tool_input: { file_path: "book/manuscript/chapter-009-existing.md" } }), "")

    // Corrupt _tracking-state.json still hard-denies.
    write(path.join(root, "book/tracking/_tracking-state.json"), "{not-json\n")
    assert.match(
      assertDenied(invoke("pre-tool-prose-guard", { tool_name: "Write", tool_input: { file_path: "book/manuscript/chapter-009-existing.md" } }), "corrupt state"),
      /cannot be parsed/
    )

    // Manual context.md revision mismatch is softened to non-blocking additionalContext (no permissionDecision:"deny").
    write(path.join(root, "book/tracking/_tracking-state.json"), JSON.stringify({ schema_version: 4, state_revision: 1, last_committed_chapter: 0 }))
    const mismatchOut = JSON.parse(invoke("pre-tool-prose-guard", { tool_name: "Write", tool_input: { file_path: "book/manuscript/chapter-009-existing.md" } }))
    assert.equal(mismatchOut.hookSpecificOutput?.hookEventName, "PreToolUse")
    assert.equal(mismatchOut.hookSpecificOutput?.permissionDecision, undefined)
    assert.match(mismatchOut.hookSpecificOutput?.additionalContext, /Pre-write prose reminder/)
    assert.match(mismatchOut.hookSpecificOutput?.additionalContext, /state_revision/)
    writeCleanState(path.join(root, "book"), 1)

    // Prior-chapter toxic prose & out-of-order chapter jump emit non-blocking additionalContext.
    write(path.join(root, "book/manuscript/chapter-001-old.md"), "# Chapter 1\nHis voice was low, yet it carried weight.\nHis tone was low, yet it filled the room.\n")
    writeOutline(path.join(root, "book/outline/chapter-002.md"))
    const toxicOut = JSON.parse(invoke("pre-tool-prose-guard", { tool_name: "Write", tool_input: { file_path: "book/manuscript/chapter-002-new.md" } }))
    assert.equal(toxicOut.hookSpecificOutput?.permissionDecision, undefined)
    assert.match(toxicOut.hookSpecificOutput?.additionalContext, /possible AI-tell soft matches/)
    writeOutline(path.join(root, "book/outline/chapter-005.md"))
    const jumpOut = JSON.parse(invoke("pre-tool-prose-guard", { tool_name: "Write", tool_input: { file_path: "book/manuscript/chapter-005-jump.md" } }))
    assert.equal(jumpOut.hookSpecificOutput?.permissionDecision, undefined)
    assert.match(jumpOut.hookSpecificOutput?.additionalContext, /intentionally skipped a chapter/)
    writeCleanState(path.join(root, "book"))

    // Short prose & story-import window.
    write(path.join(root, "short/setting.md"), "")
    assertDenied(invoke("pre-tool-prose-guard", { tool_name: "Write", tool_input: { file_path: "short/draft.md" } }), "short missing outline")
    write(path.join(root, "short/section-outline.md"), "")
    assert.equal(invoke("pre-tool-prose-guard", { tool_name: "Write", tool_input: { file_path: "short/draft.md" } }), "")

    fs.mkdirSync(path.join(root, "impbook/manuscript"), { recursive: true })
    fs.mkdirSync(path.join(root, "deconstructions/impbook"), { recursive: true })
    assert.equal(invoke("pre-tool-prose-guard", { tool_name: "Write", tool_input: { file_path: "impbook/manuscript/chapter-1-import.md" } }), "")
    writeOutline(path.join(root, "impbook/outline/chapter-002.md"))
    write(path.join(root, "impbook/tracking/_tracking-state.json"), "{corrupt-json\n")
    write(path.join(root, "impbook/tracking/context.md"), "> Revision: 0\n")
    assertDenied(invoke("pre-tool-prose-guard", { tool_name: "Write", tool_input: { file_path: "impbook/manuscript/chapter-2-import.md" } }), "post-import corrupt state")
    write(path.join(root, "impbook/tracking/_tracking-state.json"), JSON.stringify({ schema_version: 4, state_revision: 1, last_committed_chapter: 1 }))
    const impSoftOut = JSON.parse(invoke("pre-tool-prose-guard", { tool_name: "Write", tool_input: { file_path: "impbook/manuscript/chapter-2-import.md" } }))
    assert.equal(impSoftOut.hookSpecificOutput?.permissionDecision, undefined)
    assert.match(impSoftOut.hookSpecificOutput?.additionalContext, /state_revision/)

    // Bash mention vs write.
    assert.equal(invoke("pre-tool-prose-guard", { tool_name: "Bash", tool_input: { command: "grep -n book/manuscript/chapter-7.md notes.md" } }), "")
    assertDenied(invoke("pre-tool-prose-guard", { tool_name: "Bash", tool_input: { command: "cat draft.md > book/manuscript/chapter-7-x.md" } }), "bash write")

    // Commit advisory.
    write(path.join(root, "book/manuscript/chapter-1.md"), "Age: 18\n")
    write(path.join(root, "short/draft.md"), "height: 180\n")
    execFileSync("git", ["-C", root, "add", "book/manuscript/chapter-1.md", "short/draft.md"])
    const commitOut = JSON.parse(invoke("pre-tool-commit-advisory", { tool_name: "Bash", tool_input: { command: "git commit -m test" } }))
    assert.match(commitOut.hookSpecificOutput.additionalContext, /prose hard-codes character attributes/)
    assert.match(commitOut.hookSpecificOutput.additionalContext, /short\/draft\.md/)
    assert.equal(invoke("pre-tool-commit-advisory", { tool_name: "Bash", tool_input: { command: "echo git commit docs" } }), "")

    // SessionStart + agents_version staleness + compact + stop sweep.
    const contract = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "scripts/current-contract.json"), "utf8"))
    const currentAgentsVer = contract.agents_version
    write(path.join(root, ".active-book"), "book\n")

    write(path.join(root, ".story-deployed"), `agents_version: ${currentAgentsVer - 1}\ntarget_cli: codex\n`)
    const ssStale = JSON.parse(invoke("session-start", { hook_event_name: "SessionStart" }))
    assert.match(ssStale.hookSpecificOutput.additionalContext, new RegExp(`is older than v${currentAgentsVer}`))
    assert.match(ssStale.hookSpecificOutput.additionalContext, /\$story-setup/)

    write(path.join(root, ".story-deployed"), `agents_version: ${currentAgentsVer + 1}\ntarget_cli: codex\n`)
    const ssFuture = JSON.parse(invoke("session-start", { hook_event_name: "SessionStart" }))
    assert.match(ssFuture.hookSpecificOutput.additionalContext, new RegExp(`is newer than this hook supports \\(v${currentAgentsVer}\\)`))
    assert.match(ssFuture.hookSpecificOutput.additionalContext, /Do not downgrade/)

    write(path.join(root, ".story-deployed"), "target_cli: codex\n")
    const ssMissingVer = JSON.parse(invoke("session-start", { hook_event_name: "SessionStart" }))
    assert.match(ssMissingVer.hookSpecificOutput.additionalContext, /missing a numeric agents_version/)

    write(path.join(root, ".story-deployed"), `agents_version: ${currentAgentsVer}\ntarget_cli: codex\n`)
    const ss = JSON.parse(invoke("session-start", { hook_event_name: "SessionStart" }))
    assert.match(ss.hookSpecificOutput.additionalContext, /Active book/)
    assert.ok(!ss.hookSpecificOutput.additionalContext.includes(`is older than v${currentAgentsVer}`))
    assert.ok(!ss.hookSpecificOutput.additionalContext.includes("is newer than this hook"))
    assert.ok(!ss.hookSpecificOutput.additionalContext.includes("missing a numeric agents_version"))
    const preC = JSON.parse(invoke("pre-compact", { hook_event_name: "PreCompact" }))
    assert.match(preC.systemMessage, /Story Compact Summary/)
    const postC = JSON.parse(invoke("post-compact", { hook_event_name: "PostCompact" }))
    assert.match(postC.systemMessage, /Story Compact Summary/)

    // Stop sweep flags untracked truncated prose and ignores committed files.
    const pad = "He gripped the coin and walked toward the door while the rain kept falling on the roof. ".repeat(6)
    write(path.join(root, "book/manuscript/chapter-006-truncated.md"), `# Chapter 6\n\n${pad}\nHe rushed forward and slammed his fist into`)
    const stopHit = JSON.parse(invoke("stop", { hook_event_name: "Stop" }))
    assert.equal(stopHit.continue, true)
    assert.match(stopHit.systemMessage, /possible truncation/)
    assert.match(stopHit.systemMessage, /chapter-006-truncated\.md/)
    execFileSync("git", ["-C", root, "add", "-A"])
    execFileSync("git", ["-C", root, "commit", "-qm", "wip"])
    const stopClean = JSON.parse(invoke("stop", { hook_event_name: "Stop" }))
    assert.deepEqual(stopClean, { continue: true })

    // Short-story draft.md Stop parity: mid-draft (<1000 words, 5 not-is + trailer) silent;
    // 6 not-is emits soft advisory wording (not hard blocking header); hard degeneration keeps hard header.
    const shortFive = [
      "This was not kindness, but fear.",
      "That was not coincidence, but a setup.",
      "She was not confused, but pretending.",
      "This was not an accident, but a plan.",
      "It was real, not fake.",
    ].join("\n")
    const shortPad = "The streetlights flickered on one by one while the cold wind pushed through the empty alley. ".repeat(6)
    write(path.join(root, "short/draft.md"), `# Draft\n\n${shortPad}\n${shortFive}\nNobody knew the truth.\nThis was only the beginning.\nShe closed the door.\n`)
    const shortStopSilent = JSON.parse(invoke("stop", { hook_event_name: "Stop" }))
    assert.deepEqual(shortStopSilent, { continue: true })

    write(path.join(root, "short/draft.md"), `# Draft\n\n${shortPad}\n${shortFive}\nIt was not surrender, but a reckoning.\nShe closed the door.\n`)
    const shortStopSoft = JSON.parse(invoke("stop", { hook_event_name: "Stop" }))
    assert.equal(shortStopSoft.continue, true)
    assert.match(shortStopSoft.systemMessage, /short-form soft reminder, non-blocking/)
    assert.ok(!shortStopSoft.systemMessage.includes("Fix hard signals in the prose"))

    write(path.join(root, "short/draft.md"), `# Draft\n\n${shortPad}\nShe rushed forward and grabbed`)
    const shortStopHard = JSON.parse(invoke("stop", { hook_event_name: "Stop" }))
    assert.equal(shortStopHard.continue, true)
    assert.match(shortStopHard.systemMessage, /Fix hard signals in the prose/)
    assert.match(shortStopHard.systemMessage, /possible truncation/)
    execFileSync("git", ["-C", root, "add", "-A"])
    execFileSync("git", ["-C", root, "commit", "-qm", "wip-short"])

    // SessionStart continuity (staleness + duplicate titles).
    writeCleanState(path.join(root, "contbook"))
    const ctxFile = path.join(root, "contbook/tracking/context.md")
    const oldTime = new Date(Date.now() - 10_000)
    fs.utimesSync(ctxFile, oldTime, oldTime)
    write(path.join(root, "contbook/manuscript/chapter-001-battle.md"), "# Chapter 1 Battle\nProse.\n")
    write(path.join(root, "contbook/manuscript/chapter-002-battle.md"), "# Chapter 2 Battle\nProse.\n")
    const ssCont = JSON.parse(invoke("session-start", { hook_event_name: "SessionStart" }))
    assert.match(ssCont.hookSpecificOutput.additionalContext, /tracking\/context\.md is older/)
    assert.match(ssCont.hookSpecificOutput.additionalContext, /share the title "battle"/)

    // __dirname self-location when env is bogus and cwd is unrelated.
    writeOutline(path.join(root, "book/outline/chapter-008.md"))
    writeCleanState(path.join(root, "book"), 7)
    const selfOut = runHook(
      hook,
      "pre-tool-prose-guard",
      { tool_name: "Write", tool_input: { file_path: "book/manuscript/chapter-8-x.md" } },
      { cwd: os.tmpdir(), env: { CODEX_PROJECT_DIR: path.join(root, "does-not-exist") } }
    )
    assert.equal(selfOut, "")
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("Codex non-git launcher root resolution, missing-deployment no-op, isPathInside, and windowsHide", () => {
  const tmp = mkTmp("codex-launcher-")
  try {
    const nonGit = path.join(tmp, "non-git-project")
    deployCodexHooks(nonGit)
    fs.mkdirSync(path.join(nonGit, "book/manuscript"), { recursive: true })
    fs.mkdirSync(path.join(nonGit, "book/outline"), { recursive: true })
    const nested = path.join(nonGit, "nested/a/b")
    fs.mkdirSync(nested, { recursive: true })

    const hooksJson = JSON.parse(fs.readFileSync(path.join(nonGit, ".codex/hooks.json"), "utf8"))
    const entry = hooksJson.hooks.PreToolUse[0].hooks[0]
    const cleanEnv = { ...process.env }
    delete cleanEnv.CODEX_PROJECT_DIR
    delete cleanEnv.CLAUDE_PROJECT_DIR

    const payload = JSON.stringify({ tool_name: "Write", tool_input: { file_path: "book/manuscript/chapter-004-nongit.md" } })
    if (process.platform === "win32") {
      const res = spawnSync(entry.commandWindows, { cwd: nested, input: payload, encoding: "utf8", shell: true, env: cleanEnv })
      assert.equal(res.status, 0, res.stderr)
      assertDenied(res.stdout, "commandWindows nested deny")
    } else {
      const res = spawnSync("sh", ["-c", entry.command], { cwd: nested, input: payload, encoding: "utf8", env: cleanEnv })
      assert.equal(res.status, 0, res.stderr)
      assertDenied(res.stdout, "POSIX launcher nested deny")

      writeOutline(path.join(nonGit, "book/outline/chapter-004.md"))
      writeCleanState(path.join(nonGit, "book"), 3)
      const allow = spawnSync("sh", ["-c", entry.command], { cwd: nested, input: payload, encoding: "utf8", env: cleanEnv })
      assert.equal(allow.status, 0, allow.stderr)
      assert.equal(allow.stdout, "")

      const noDeploy = path.join(tmp, "no-deploy/x/y")
      fs.mkdirSync(noDeploy, { recursive: true })
      const noop = spawnSync("sh", ["-c", entry.command], { cwd: noDeploy, input: payload, encoding: "utf8", env: cleanEnv })
      assert.equal(noop.status, 0)
      assert.equal(noop.stdout, "")
      assert.ok(!noop.stderr.includes("//.codex"))
    }

    // isPathInside cross-volume safety & windowsHide on git subprocesses.
    const origSpawn = childProcess.spawnSync
    const calls = []
    try {
      childProcess.spawnSync = (cmd, args, opts) => {
        calls.push({ cmd, args, opts })
        return origSpawn(cmd, args, opts)
      }
      syncBuiltinESMExports()
      const hookPath = path.join(HOOKS_SRC, "story_codex_hook.js")
      delete require.cache[require.resolve(hookPath)]
      const mod = require(hookPath)
      assert.equal(mod.isPathInside("C:\\repo", "D:\\elsewhere", path.win32), false)
      assert.equal(mod.isPathInside("C:\\repo", "C:\\repo\\..draft", path.win32), true)
      assert.equal(mod.isPathInside("C:\\repo", "C:\\repo\\sub", path.win32), true)

      execFileSync("git", ["-C", nonGit, "init", "-q"])
      mod.findChangedProseFiles(nonGit)
      const gitCalls = calls.filter((c) => c.cmd === "git")
      assert.ok(gitCalls.length >= 3, "expected findChangedProseFiles to invoke git")
      assert.ok(gitCalls.every((c) => c.opts?.windowsHide === true), "every Codex hook git call must pass windowsHide: true")
    } finally {
      childProcess.spawnSync = origSpawn
      syncBuiltinESMExports()
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test("Codex hooks fail open when story_hook_core.js is missing or corrupt, and handle symlinked workspace roots", () => {
  const tmp = mkTmp("codex-failopen-")
  try {
    // Missing story_hook_core.js (direct hook + launcher).
    const missingProj = path.join(tmp, "missing-core")
    const missingHook = deployCodexHooks(missingProj)
    fs.rmSync(path.join(missingProj, ".codex/hooks/story_hook_core.js"))

    const stopDirect = runHook(missingHook, "stop", { hook_event_name: "Stop" }, { cwd: missingProj, env: { CODEX_PROJECT_DIR: missingProj } })
    assert.deepEqual(JSON.parse(stopDirect), { continue: true }, "stop must emit continue:true when story_hook_core.js is missing")
    const ssDirect = runHook(missingHook, "session-start", { hook_event_name: "SessionStart" }, { cwd: missingProj, env: { CODEX_PROJECT_DIR: missingProj } })
    assert.equal(ssDirect, "", "session-start must fail open cleanly when story_hook_core.js is missing")

    if (process.platform === "win32") {
      const launcher = path.join(missingProj, ".codex/hooks/run-story-hook.cmd")
      const stopLauncher = spawnSync(launcher, ["stop"], { cwd: missingProj, input: "{}", encoding: "utf8", shell: true })
      assert.equal(stopLauncher.status, 0, stopLauncher.stderr)
      assert.deepEqual(JSON.parse(stopLauncher.stdout.trim()), { continue: true })
      const ssLauncher = spawnSync(launcher, ["session-start"], { cwd: missingProj, input: "{}", encoding: "utf8", shell: true })
      assert.equal(ssLauncher.status, 0, ssLauncher.stderr)
    } else {
      const launcher = path.join(missingProj, ".codex/hooks/run-story-hook.sh")
      const stopLauncher = spawnSync("sh", [launcher, "stop"], { cwd: missingProj, input: "{}", encoding: "utf8" })
      assert.equal(stopLauncher.status, 0, stopLauncher.stderr)
      assert.deepEqual(JSON.parse(stopLauncher.stdout), { continue: true })
      const ssLauncher = spawnSync("sh", [launcher, "session-start"], { cwd: missingProj, input: "{}", encoding: "utf8" })
      assert.equal(ssLauncher.status, 0, ssLauncher.stderr)
      assert.equal(ssLauncher.stdout, "")
    }

    // Corrupt story_hook_core.js (syntax error / runtime throw).
    const corruptProj = path.join(tmp, "corrupt-core")
    const corruptHook = deployCodexHooks(corruptProj)
    fs.writeFileSync(path.join(corruptProj, ".codex/hooks/story_hook_core.js"), "throw new Error('corrupt core')\n", "utf8")

    const stopCorrupt = runHook(corruptHook, "stop", { hook_event_name: "Stop" }, { cwd: corruptProj, env: { CODEX_PROJECT_DIR: corruptProj } })
    assert.deepEqual(JSON.parse(stopCorrupt), { continue: true }, "stop must emit continue:true when story_hook_core.js is corrupt")
    const guardCorrupt = runHook(
      corruptHook,
      "pre-tool-prose-guard",
      { tool_name: "Write", tool_input: { file_path: "book/manuscript/chapter-1.md" } },
      { cwd: corruptProj, env: { CODEX_PROJECT_DIR: corruptProj } }
    )
    assert.equal(guardCorrupt, "", "pre-tool-prose-guard must fail open cleanly when story_hook_core.js is corrupt")

    // Symlinked workspace root with subdir input.cwd and unset CODEX_PROJECT_DIR.
    if (process.platform !== "win32") {
      const realProj = path.join(tmp, "real-proj")
      deployCodexHooks(realProj)
      fs.mkdirSync(path.join(realProj, "sub-book/manuscript"), { recursive: true })
      fs.mkdirSync(path.join(realProj, "sub-book/outline"), { recursive: true })
      const linkProj = path.join(tmp, "link-proj")
      fs.symlinkSync(realProj, linkProj)
      const linkHook = path.join(linkProj, ".codex/hooks/story_codex_hook.js")
      const cleanEnv = { ...process.env }
      delete cleanEnv.CODEX_PROJECT_DIR
      delete cleanEnv.CLAUDE_PROJECT_DIR
      const res = spawnSync(process.execPath, [linkHook, "pre-tool-prose-guard"], {
        cwd: linkProj,
        input: JSON.stringify({
          cwd: path.join(linkProj, "sub-book"),
          tool_name: "Write",
          tool_input: { file_path: "manuscript/chapter-3-softlink.md" },
        }),
        encoding: "utf8",
        env: cleanEnv,
      })
      assert.equal(res.status, 0, res.stderr)
      assert.match(assertDenied(res.stdout, "symlinked workspace subdir cwd"), /sub-book\/outline\/chapter-003\.md/)
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
