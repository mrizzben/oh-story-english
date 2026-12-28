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
const HOOKS_SRC = path.join(REPO_ROOT, "skills/story-setup/references/templates/hooks")
const OPENCODE_SRC = path.join(REPO_ROOT, "skills/story-setup/references/opencode")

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

function writeCleanState(book, lastCommitted = 0, revision = 0) {
  write(
    path.join(book, "tracking/_tracking-state.json"),
    JSON.stringify({ schema_version: 4, state_revision: revision, last_committed_chapter: lastCommitted }) + "\n"
  )
  write(path.join(book, "tracking/context.md"), `> Revision: ${revision}\n`)
}

function deployClaudeHooks(root) {
  const dst = path.join(root, ".claude/hooks")
  fs.mkdirSync(dst, { recursive: true })
  for (const name of ["run-story-hook.sh", "story_hook_cli.js", "story_hook_core.js"]) {
    fs.copyFileSync(path.join(HOOKS_SRC, name), path.join(dst, name))
  }
  fs.chmodSync(path.join(dst, "run-story-hook.sh"), 0o755)
  fs.chmodSync(path.join(dst, "story_hook_cli.js"), 0o755)
  return path.join(dst, "run-story-hook.sh")
}

function runLauncher(launcher, event, { root, input = "", env = {}, cwd = root } = {}) {
  return spawnSync("bash", [launcher, event], {
    cwd,
    input: typeof input === "string" ? input : JSON.stringify(input),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: root, STORY_NO_UPDATE_CHECK: "1", ...env },
  })
}

const PAD = "He turned the brass key over in his palm and watched the rain slide down the window while the house settled into silence. ".repeat(6)

test("Claude post-tool-prose-check: zero over-capture, hard signals, whitelist, rescan hint, triage wording", () => {
  const root = mkTmp("claude-backstop-")
  try {
    const launcher = deployClaudeHooks(root)

    write(path.join(root, "book/settings/background.md"), "# Setting\nProtagonist Ethan.\n")
    write(path.join(root, "book/outline/chapter-001.md"), "## Chapter 1 Outline\nEthan pushes open the old bookshop door on a rainy night and finds his mentor waiting behind the counter.\n")
    write(path.join(root, "book/outline/outline.md"), "# Outline\nChapter 1 Chapter 2 outline next chapter\n")
    write(path.join(root, "book/outline/volume-001.md"), "# Volume 1\nVolume outline.\n")
    write(path.join(root, "book/x.js"), "const x = 1; // outline next chapter As an AI, I cannot continue\n")
    write(path.join(root, "docs/draft.md"), "## Draft\nAccording to the outline, As an AI I cannot continue.\n")
    write(path.join(root, "detached/manuscript/chapter-005.md"), "## Chapter 5\nAccording to the outline, As an AI I cannot continue.\n")
    write(path.join(root, "book/manuscript/chapter-001-very-short.md"), "He")

    const run = (filePath) => {
      const res = runLauncher(launcher, "post-tool-prose-check", {
        root,
        input: { tool_input: { file_path: filePath } },
      })
      assert.equal(res.status, 0, res.stderr)
      return res.stdout
    }

    // Non-prose files must be silent.
    for (const nonProse of [
      "book/outline/chapter-001.md",
      "book/outline/outline.md",
      "book/outline/volume-001.md",
      "book/x.js",
      "book/settings/background.md",
      "docs/draft.md",
      "detached/manuscript/chapter-005.md",
    ]) {
      assert.equal(run(path.join(root, nonProse)), "", `over-capture on ${nonProse}`)
    }

    assert.match(run(path.join(root, "book/manuscript/chapter-001-very-short.md")), /Prose fallback check/)

    write(path.join(root, "book/manuscript/chapter-010-battle.md"), `# Chapter 10 The Final Battle\n\n${PAD}\nEither live or die.\nEither fight or run.\n“As your AI butler, I will stay to the end.”\nHe finally stopped.\n`)
    assert.equal(run(path.join(root, "book/manuscript/chapter-010-battle.md")), "")

    write(path.join(root, "book/manuscript/chapter-011-truncated.md"), `# Chapter 11\n\n${PAD}\nHe rushed forward and slammed his fist into`)
    assert.match(run(path.join(root, "book/manuscript/chapter-011-truncated.md")), /possible truncation/)

    write(path.join(root, "book/manuscript/chapter-012-refusal.md"), `# Chapter 12\n\n${PAD}\nAs an AI, I cannot continue writing this part.\n`)
    assert.match(run(path.join(root, "book/manuscript/chapter-012-refusal.md")), /metadata leak/)

    write(path.join(root, "book/manuscript/chapter-013-workflow.md"), `# Chapter 13\n\n${PAD}\nAccording to the chapter outline, he should appear now.\nHe appeared.\n`)
    assert.match(run(path.join(root, "book/manuscript/chapter-013-workflow.md")), /workflow\/meta term leaked/)

    write(path.join(root, "book/manuscript/chapter-014-repeat.md"), `# Chapter 14\n\n${PAD}\nHe clenched his fist and slowly walked closer.\nHe clenched his fist and slowly walked closer.\nHe stopped.\n`)
    assert.match(run(path.join(root, "book/manuscript/chapter-014-repeat.md")), /repeated line/)

    write(
      path.join(root, "book/manuscript/chapter-015-single.md"),
      `# Chapter 15 Single occurrence\n\n${PAD}\nHis voice was low, yet it carried weight.\nThis was not retreat, but a test.\nNo music, no chorus, no teleprompter.\nNobody knew where he went.\nHe closed the door.\n`
    )
    assert.equal(run(path.join(root, "book/manuscript/chapter-015-single.md")), "")

    // Book-local .deslop-whitelist + rescan hints + triage wording.
    write(path.join(root, "whitelist-book/.deslop-whitelist"), "# Whitelist\nHis voice was low, yet it carried weight\n")
    for (const b of ["whitelist-book", "control-book"]) {
      fs.mkdirSync(path.join(root, b, "outline"), { recursive: true })
      write(
        path.join(root, b, "manuscript/chapter-001-opening.md"),
        `# Chapter 1 Opening\n\n${PAD}\nHis voice was low, yet it carried weight.\nHis tone was low, yet it filled the room.\nHe closed the door.\n`
      )
    }
    const ctrlOut = run(path.join(root, "control-book/manuscript/chapter-001-opening.md"))
    assert.match(ctrlOut, /voice-contrast/)
    assert.match(ctrlOut, /storyctl\.js chapter check --project <book> --chapter 1/)
    assert.ok(!ctrlOut.includes("check-ai-patterns.js"))
    assert.match(ctrlOut, /truncation\/refusal\/workflow-term -> rewrite that passage; AI-tells -> fix in place/)
    assert.ok(!run(path.join(root, "whitelist-book/manuscript/chapter-001-opening.md")).includes("voice-contrast"))

    write(path.join(root, "short-book/setting.md"), "# Setting\n")
    write(
      path.join(root, "short-book/draft.md"),
      `# Draft\n\n${PAD}\nHis voice was low, yet it carried weight.\nHis tone was low, yet it filled the room.\nHe closed the door.\n`
    )
    const shortOut = run(path.join(root, "short-book/draft.md"))
    assert.match(shortOut, /check-ai-patterns\.js --check <draft file>/)
    assert.ok(!shortOut.includes("storyctl"))
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("Claude detect-story-gaps continuity (staleness, dup-title, state checks, clean silent, short non-staleness)", () => {
  const makeBook = (root) => {
    for (const s of ["character.md", "world.md", "power.md"]) write(path.join(root, "book/settings", s), "x\n")
    write(path.join(root, "book/outline/volume-001.md"), "Volume outline\n")
    writeCleanState(path.join(root, "book"), 0, 0)
  }

  // Staleness + duplicate title.
  const t1 = mkTmp("claude-cont1-")
  try {
    const launcher = deployClaudeHooks(t1)
    makeBook(t1)
    const oldTime = new Date(Date.now() - 10_000)
    fs.utimesSync(path.join(t1, "book/tracking/context.md"), oldTime, oldTime)
    write(path.join(t1, "book/manuscript/chapter-001-battle.md"), "# Chapter 1 Battle\nProse.\n")
    write(path.join(t1, "book/manuscript/chapter-002-battle.md"), "# Chapter 2 Battle\nProse.\n")
    const out = runLauncher(launcher, "detect-story-gaps", { root: t1 }).stdout
    assert.match(out, /tracking\/context\.md is older/)
    assert.match(out, /share the title "battle"/)
  } finally {
    fs.rmSync(t1, { recursive: true, force: true })
  }

  // Mismatched / malformed / missing state.
  for (const [kind, setup, expected] of [
    ["mismatch", (b) => write(path.join(b, "tracking/_tracking-state.json"), JSON.stringify({ schema_version: 4, state_revision: 1, last_committed_chapter: 0 })), /does not match state_revision/],
    ["malformed", (b) => write(path.join(b, "tracking/_tracking-state.json"), "{not-json"), /cannot be parsed/],
    ["missing", (b) => fs.unlinkSync(path.join(b, "tracking/_tracking-state.json")), /_tracking-state\.json is missing/],
  ]) {
    const tm = mkTmp(`claude-cont-${kind}-`)
    try {
      const launcher = deployClaudeHooks(tm)
      makeBook(tm)
      write(path.join(tm, "book/manuscript/chapter-001-opening.md"), "# Chapter 1 Opening\nProse.\n")
      setup(path.join(tm, "book"))
      const out = runLauncher(launcher, "detect-story-gaps", { root: tm }).stdout
      assert.match(out, expected, kind)
    } finally {
      fs.rmSync(tm, { recursive: true, force: true })
    }
  }

  // Clean project silent.
  const t2 = mkTmp("claude-cont2-")
  try {
    const launcher = deployClaudeHooks(t2)
    makeBook(t2)
    write(path.join(t2, "book/manuscript/chapter-001-opening.md"), "# Chapter 1 Opening\nProse.\n")
    write(path.join(t2, "book/manuscript/chapter-002-turn.md"), "# Chapter 2 Turn\nProse.\n")
    const future = new Date(Date.now() + 5000)
    fs.utimesSync(path.join(t2, "book/tracking/context.md"), future, future)
    assert.equal(runLauncher(launcher, "detect-story-gaps", { root: t2 }).stdout, "")
  } finally {
    fs.rmSync(t2, { recursive: true, force: true })
  }
})

test("Claude pre-tool-prose-guard drive-letter paths (issue #184), analysis-input-guard, and windowsHide", () => {
  const root = mkTmp("claude-paths-")
  try {
    const launcher = deployClaudeHooks(root)
    // POSIX contrapositive for issue #184: create fixture ONLY under $root/C:/book184.
    let createdColonDir = false
    try {
      writeOutline(path.join(root, "C:/book184/outline/chapter-002.md"))
      writeCleanState(path.join(root, "C:/book184"), 1)
      createdColonDir = true
    } catch {}
    if (createdColonDir && process.platform !== "win32") {
      for (const fp of ["C:/book184/manuscript/chapter-2-x.md", "C:\\book184\\manuscript\\chapter-2-x.md"]) {
        const res = runLauncher(launcher, "pre-tool-prose-guard", {
          root,
          input: { tool_name: "Write", tool_input: { file_path: fp } },
        })
        assert.equal(res.status, 2, `Windows drive path should not root-join: ${fp}`)
      }
      fs.rmSync(path.join(root, "C:"), { recursive: true, force: true })
    }

    // analysis-input-guard stays working directly via story_hook_cli.js.
    const cli = path.join(root, ".claude/hooks/story_hook_cli.js")
    write(path.join(root, "deconstructions/sample/_progress.md"), "# Progress\n")
    const ok = spawnSync(process.execPath, [cli, "analysis-input-guard"], {
      cwd: root,
      input: JSON.stringify({ tool_input: { file_path: "deconstructions/sample/_analysis_cache/input-RAW-1-3.md" } }),
      encoding: "utf8",
      env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    })
    assert.equal(ok.status, 0, ok.stderr)

    const bad = spawnSync(process.execPath, [cli, "analysis-input-guard"], {
      cwd: root,
      input: JSON.stringify({ tool_input: { file_path: "deconstructions/sample/draft.md" } }),
      encoding: "utf8",
      env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    })
    assert.equal(bad.status, 2)
    assert.match(bad.stderr, /Blocked chapter-extractor write/)

    // Pre-write hard blocks vs soft advisory warnings (exit 0 + additionalContext JSON).
    const softBook = path.join(root, "soft-gate-book")
    writeOutline(path.join(softBook, "outline/chapter-002.md"))
    writeOutline(path.join(softBook, "outline/chapter-005.md"))
    write(
      path.join(softBook, "manuscript/chapter-1-old.md"),
      "# Chapter 1\nHis voice was low, yet it carried weight.\nHis tone was low, yet it filled the room.\n"
    )

    // Corrupt _tracking-state.json still hard-blocks (exit 2).
    write(path.join(softBook, "tracking/_tracking-state.json"), "{corrupt-json\n")
    const corruptRes = runLauncher(launcher, "pre-tool-prose-guard", {
      root,
      input: { tool_name: "Write", tool_input: { file_path: "soft-gate-book/manuscript/chapter-2-new.md" } },
    })
    assert.equal(corruptRes.status, 2)
    assert.match(corruptRes.stderr, /cannot be parsed/)

    // Wrong schema_version still hard-blocks (exit 2).
    write(path.join(softBook, "tracking/_tracking-state.json"), JSON.stringify({ schema_version: 3, state_revision: 0, last_committed_chapter: 1 }))
    const schemaRes = runLauncher(launcher, "pre-tool-prose-guard", {
      root,
      input: { tool_name: "Write", tool_input: { file_path: "soft-gate-book/manuscript/chapter-2-new.md" } },
    })
    assert.equal(schemaRes.status, 2)
    assert.match(schemaRes.stderr, /schema_version=4/)

    // Prior-chapter toxic prose: exit 0 (ALLOWED) + non-blocking PreToolUse additionalContext JSON.
    writeCleanState(softBook, 1, 0)
    const toxicRes = runLauncher(launcher, "pre-tool-prose-guard", {
      root,
      input: { tool_name: "Write", tool_input: { file_path: "soft-gate-book/manuscript/chapter-2-new.md" } },
    })
    assert.equal(toxicRes.status, 0, toxicRes.stderr)
    const toxicJson = JSON.parse(toxicRes.stdout)
    assert.equal(toxicJson.hookSpecificOutput?.hookEventName, "PreToolUse")
    assert.match(toxicJson.hookSpecificOutput?.additionalContext, /Pre-write prose reminder/)
    assert.match(toxicJson.hookSpecificOutput?.additionalContext, /possible AI-tell soft matches/)

    // Out-of-order chapter jump via Bash: exit 0 (ALLOWED) + non-blocking additionalContext JSON.
    const jumpRes = runLauncher(launcher, "pre-tool-prose-guard", {
      root,
      input: { tool_name: "Bash", tool_input: { command: "cat > soft-gate-book/manuscript/chapter-5-jump.md <<EOF\nProse.\nEOF" } },
    })
    assert.equal(jumpRes.status, 0, jumpRes.stderr)
    const jumpJson = JSON.parse(jumpRes.stdout)
    assert.equal(jumpJson.hookSpecificOutput?.hookEventName, "PreToolUse")
    assert.match(jumpJson.hookSpecificOutput?.additionalContext, /intentionally skipped a chapter/)

    // Manual context.md revision mismatch: exit 0 (ALLOWED) + non-blocking additionalContext JSON.
    write(path.join(softBook, "tracking/context.md"), "> Revision: 99\n")
    const revRes = runLauncher(launcher, "pre-tool-prose-guard", {
      root,
      input: { tool_name: "Write", tool_input: { file_path: "soft-gate-book/manuscript/chapter-1-old.md" } },
    })
    assert.equal(revRes.status, 0, revRes.stderr)
    const revJson = JSON.parse(revRes.stdout)
    assert.match(revJson.hookSpecificOutput?.additionalContext, /Revision: 99|revision 99|state_revision/)

    // Verify story_hook_cli.js passes windowsHide: true on git rev-parse.
    const origSpawn = childProcess.spawnSync
    const calls = []
    try {
      childProcess.spawnSync = (cmd, args, opts) => {
        calls.push({ cmd, args, opts })
        return origSpawn(cmd, args, opts)
      }
      syncBuiltinESMExports()
      const cliSrc = path.join(HOOKS_SRC, "story_hook_cli.js")
      delete require.cache[require.resolve(cliSrc)]
      const mod = require(cliSrc)
      const prevEnv = process.env.CLAUDE_PROJECT_DIR
      delete process.env.CLAUDE_PROJECT_DIR
      try {
        mod.projectRoot({ cwd: REPO_ROOT })
      } finally {
        if (prevEnv !== undefined) process.env.CLAUDE_PROJECT_DIR = prevEnv
      }
      const gitCalls = calls.filter((c) => c.cmd === "git")
      assert.ok(gitCalls.length >= 1)
      assert.ok(gitCalls.every((c) => c.opts?.windowsHide === true), "story_hook_cli.js git calls must pass windowsHide: true")
    } finally {
      childProcess.spawnSync = origSpawn
      syncBuiltinESMExports()
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("Claude hooks end-to-end under plain UTF-8 English paths", () => {
  const root = mkTmp("claude-utf8-")
  try {
    const launcher = deployClaudeHooks(root)
    execFileSync("git", ["-C", root, "init", "-q"])
    execFileSync("git", ["-C", root, "config", "user.email", "t@t.t"])
    execFileSync("git", ["-C", root, "config", "user.name", "t"])

    const book = path.join(root, "account-book")
    fs.mkdirSync(path.join(book, "manuscript"), { recursive: true })
    fs.mkdirSync(path.join(book, "outline"), { recursive: true })
    fs.mkdirSync(path.join(book, "settings"), { recursive: true })
    write(path.join(root, ".active-book"), "account-book\n")

    const guard = (fp) =>
      runLauncher(launcher, "pre-tool-prose-guard", {
        root,
        input: { tool_name: "Write", tool_input: { file_path: fp } },
      }).status

    assert.equal(guard("account-book/manuscript/chapter-1-opening.md"), 2)
    writeOutline(path.join(book, "outline/chapter-1.md"))
    writeCleanState(book, 0, 0)
    assert.equal(guard("account-book/manuscript/chapter-1-opening.md"), 0)
    assert.equal(guard("account-book/manuscript/chapter-001-opening.md"), 0)

    write(path.join(book, "outline/chapter-1.md"), "# Chapter 1 Outline\n## Target emotion\n")
    assert.equal(guard("account-book/manuscript/chapter-1-opening.md"), 2)
    writeOutline(path.join(book, "outline/chapter-1.md"))
    assert.equal(guard("account-book/manuscript/chapter-1-opening.md"), 0)

    write(
      path.join(book, "tracking/foreshadowing.md"),
      "| ID | Content | Planted | Planned payoff | Status | Importance |\n|----|---------|---------|----------------|--------|------------|\n| F001 | Jade pendant identity | Ch 1 | Ch 20 | planted | high |\n| F002 | Mentor past | Ch 3 | Ch 25 | paid_off | medium |\n"
    )
    const gapClean = runLauncher(launcher, "detect-story-gaps", { root }).stdout
    assert.ok(!gapClean.includes("foreshadowing.md has expired"))

    for (let i = 1; i <= 11; i += 1) write(path.join(book, `manuscript/chapter-${i}.md`), "")
    const gapHit = runLauncher(launcher, "detect-story-gaps", { root }).stdout
    assert.match(gapHit, /account-book/)

    write(path.join(book, "manuscript/chapter-1-opening.md"), "Age: 18\n")
    execFileSync("git", ["-C", root, "add", "-A"])
    const commitOut = runLauncher(launcher, "pre-tool-commit-advisory", {
      root,
      env: { STORY_COMMIT_COMMAND: "git commit -m x" },
    }).stdout
    assert.match(commitOut, /prose hard-codes character attributes/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("Claude session-start checks agents_version via shared story_hook_core.js", () => {
  const contract = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "scripts/current-contract.json"), "utf8"))
  const ver = contract.agents_version
  const root = mkTmp("claude-agents-ver-")
  try {
    const launcher = deployClaudeHooks(root)
    write(path.join(root, ".claude/skills/story-setup/references/agent-references/dummy.md"), "# ref\n")

    const writeSentinel = (agentsLine) =>
      write(
        path.join(root, ".story-deployed"),
        [
          agentsLine,
          "setup_skill_version: 1.2.6",
          "target_cli: claude-code",
          "resolver_strategy: project-local-skill-reference",
          "references_dir: .claude/skills/story-setup/references/agent-references",
          "",
        ]
          .filter(Boolean)
          .join("\n")
      )

    writeSentinel(`agents_version: ${ver - 1}`)
    let out = runLauncher(launcher, "session-start", { root }).stdout
    assert.match(out, new RegExp(`is older than v${ver}`))
    assert.match(out, /\/story-setup/)

    writeSentinel(`agents_version: ${ver + 1}`)
    out = runLauncher(launcher, "session-start", { root }).stdout
    assert.match(out, new RegExp(`is newer than this hook supports \\(v${ver}\\)`))
    assert.match(out, /Do not downgrade/)

    writeSentinel("agents_version: invalid")
    out = runLauncher(launcher, "session-start", { root }).stdout
    assert.match(out, /missing a numeric agents_version/)

    writeSentinel(`agents_version: ${ver}`)
    out = runLauncher(launcher, "session-start", { root }).stdout
    assert.ok(!out.includes(`is older than v${ver}`))
    assert.ok(!out.includes("is newer than this hook"))
    assert.ok(!out.includes("missing a numeric agents_version"))
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("OpenCode pre-commit.sh delegates to shared story_hook_core.js and is valid POSIX sh", () => {
  const preCommitSrc = path.join(OPENCODE_SRC, "pre-commit.sh")
  const syntax = spawnSync("sh", ["-n", preCommitSrc], { encoding: "utf8" })
  assert.equal(syntax.status, 0, syntax.stderr)

  const repo = mkTmp("opencode-precommit-")
  try {
    execFileSync("git", ["-C", repo, "init", "-q"])
    const hook = path.join(repo, ".git/hooks/pre-commit")
    fs.copyFileSync(preCommitSrc, hook)
    fs.chmodSync(hook, 0o755)
    fs.mkdirSync(path.join(repo, ".opencode/plugins/lib"), { recursive: true })
    fs.copyFileSync(path.join(HOOKS_SRC, "story_hook_core.js"), path.join(repo, ".opencode/plugins/lib/story_hook_core.js"))

    write(path.join(repo, "book/manuscript/chapter-1.md"), "height: 180\n")
    write(path.join(repo, "settings/relationships.md"), "# Character relationships\n")
    write(path.join(repo, "settings/villain.md"), "No name field\n")
    execFileSync("git", ["-C", repo, "add", "-A"])

    const res = spawnSync("sh", [hook], { cwd: repo, encoding: "utf8" })
    assert.equal(res.status, 0, res.stderr)
    assert.match(res.stdout, /Story Commit Warnings/)
    assert.match(res.stdout, /prose hard-codes character attributes/)
    assert.match(res.stdout, /villain\.md/)
    assert.ok(!res.stdout.includes("relationships.md"))

    // Fail-open when core is missing.
    fs.unlinkSync(path.join(repo, ".opencode/plugins/lib/story_hook_core.js"))
    const noop = spawnSync("sh", [hook], { cwd: repo, encoding: "utf8" })
    assert.equal(noop.status, 0)
    assert.equal(noop.stdout, "")
  } finally {
    fs.rmSync(repo, { recursive: true, force: true })
  }
})

test("Claude session-start update check follows 301 redirects (-fsSL) and adopts canonical repo from html_url", () => {
  const root = mkTmp("claude-update-redirect-")
  const fakeHome = path.join(root, "home")
  const origSpawn = childProcess.spawnSync
  const prevHome = process.env.HOME
  const prevUserProfile = process.env.USERPROFILE
  const prevNoCheck = process.env.STORY_NO_UPDATE_CHECK
  const calls = []
  try {
    write(path.join(root, ".claude/skills/story/VERSION"), "0.13.4\n")
    process.env.HOME = fakeHome
    process.env.USERPROFILE = fakeHome
    delete process.env.STORY_NO_UPDATE_CHECK

    childProcess.spawnSync = (cmd, args, opts) => {
      if (cmd === "curl") {
        calls.push({ cmd, args, opts })
        return {
          status: 0,
          stdout: JSON.stringify({
            tag_name: "v0.14.0",
            html_url: "https://github.com/zenstory-ai/oh-story/releases/tag/v0.14.0",
          }),
          stderr: "",
        }
      }
      return origSpawn(cmd, args, opts)
    }
    syncBuiltinESMExports()
    const cliSrc = path.join(HOOKS_SRC, "story_hook_cli.js")
    delete require.cache[require.resolve(cliSrc)]
    const mod = require(cliSrc)

    const notice = mod.checkVersionUpdate(root)
    assert.equal(calls.length, 1)
    assert.ok(calls[0].args.includes("-fsSL"), `curl must pass -fsSL to follow GitHub repo-rename 301 redirects: ${calls[0].args.join(" ")}`)
    assert.equal(calls[0].opts?.windowsHide, true)
    assert.match(notice, /v0\.14\.0/)
    assert.match(notice, /npx skills add zenstory-ai\/oh-story -y -g/)
  } finally {
    childProcess.spawnSync = origSpawn
    syncBuiltinESMExports()
    if (prevHome !== undefined) process.env.HOME = prevHome
    else delete process.env.HOME
    if (prevUserProfile !== undefined) process.env.USERPROFILE = prevUserProfile
    else delete process.env.USERPROFILE
    if (prevNoCheck !== undefined) process.env.STORY_NO_UPDATE_CHECK = prevNoCheck
    else delete process.env.STORY_NO_UPDATE_CHECK
    fs.rmSync(root, { recursive: true, force: true })
  }
})
