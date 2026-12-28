#!/usr/bin/env node

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import childProcess, { execFileSync } from "node:child_process";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(repoRoot, "skills/story-setup/references/opencode");
const coreSrc = path.join(repoRoot, "skills/story-setup/references/templates/hooks/story_hook_core.js");
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "story-opencode-plugin-")));
const originalCwd = process.cwd();
const originalExecSync = childProcess.execSync;
const originalSpawnSync = childProcess.spawnSync;
const childProcessCalls = [];

// Thin proxy around the real child_process calls to record options: it covers the destructured
// execSync/spawnSync used by the plugin and the shared core, verifying runtime arguments instead
// of only scanning source text for "windowsHide".
childProcess.execSync = (command, options) => {
  childProcessCalls.push({ method: "execSync", command, options });
  return originalExecSync(command, options);
};
childProcess.spawnSync = (command, args, options) => {
  childProcessCalls.push({ method: "spawnSync", command, args, options });
  return originalSpawnSync(command, args, options);
};
syncBuiltinESMExports();

// plugin.ts imports "./lib/story_hook_core.js" (the prose-guard core shared with ZCode, deployed
// into .opencode/plugins/lib/). In the repo source the core is flat; only the deployed layout has
// the lib/ subdirectory, so reproduce the deployment layout in tmp for the import to resolve.
const deployDir = path.join(tmp, "plugins");
fs.mkdirSync(path.join(deployDir, "lib"), { recursive: true });
fs.copyFileSync(path.join(srcDir, "plugin.ts"), path.join(deployDir, "plugin.ts"));
fs.copyFileSync(
  coreSrc,
  path.join(deployDir, "lib", "story_hook_core.js")
);
const pluginPath = path.join(deployDir, "plugin.ts");

async function expectBlocked(action, label) {
  await assert.rejects(action, /Blocked prose write/, label);
}

function writeCleanState(book, lastCommitted = 0) {
  fs.mkdirSync(path.join(book, "tracking"), { recursive: true });
  fs.writeFileSync(
    path.join(book, "tracking", "_tracking-state.json"),
    JSON.stringify({ schema_version: 4, state_revision: 0, last_committed_chapter: lastCommitted }) + "\n",
    "utf8"
  );
  fs.writeFileSync(path.join(book, "tracking", "context.md"), "> Revision: 0\n", "utf8");
}

const OUTLINE_TEXT =
  "# Chapter 1 Outline\nEthan pushes open the old bookshop door on a rainy night and finds his mentor waiting behind the counter.\n";

try {
  execFileSync("git", ["init", "-q", tmp]);
  process.chdir(tmp);
  const imported = await import(`${pathToFileURL(pluginPath).href}?test=${Date.now()}`);
  const plugin = imported.default;
  assert.equal(plugin.id, "oh-story.story-hooks");
  assert.equal(typeof plugin.setup, "function");

  // Minimal stand-in for the OpenCode 2.x plugin context: only location / tool.hook / session.hook.
  const hooks = { tool: {}, session: {} };
  const register = (domain) => async (name, callback) => {
    hooks[domain][name] = callback;
    return { dispose: async () => {} };
  };
  // setup runs from a cwd outside the project: when the real background service loads the plugin,
  // process.cwd() is not the user's project either.
  process.chdir(os.tmpdir());
  try {
    await plugin.setup({
      location: { directory: tmp },
      tool: { hook: register("tool") },
      session: { hook: register("session") },
    });
  } finally {
    process.chdir(tmp);
  }
  assert.equal(typeof hooks.tool["execute.before"], "function");
  assert.equal(typeof hooks.tool["execute.after"], "function");
  assert.equal(typeof hooks.session.context, "function");
  assert.equal(typeof hooks.session.compaction, "function");

  // Wrap in async so a synchronous throw from a hook also appears as a rejected promise, matching
  // the runtime's Promise wrapper.
  const before = async (tool, input) => hooks.tool["execute.before"]({ tool, input });
  const after = async (tool, input, content) => {
    const event = { tool, input, status: "completed", result: { content } };
    await hooks.tool["execute.after"](event);
    return event.result.content;
  };

  fs.mkdirSync("book/manuscript", { recursive: true });
  fs.mkdirSync("book/outline", { recursive: true });
  fs.mkdirSync("book/tracking", { recursive: true });
  fs.writeFileSync("book/tracking/context.md", "# Writing Progress\n## Current Position\n", "utf8");
  fs.writeFileSync(".active-book", "book\n", "utf8");

  await expectBlocked(
    () => before("write", { path: "book/manuscript/chapter-001-opening.md" }),
    "new long prose without an outline"
  );

  fs.writeFileSync("book/outline/chapter-001.md", OUTLINE_TEXT, "utf8");
  await assert.rejects(
    () => before("write", { path: "book/manuscript/chapter-001-opening.md" }),
    /_tracking-state\.json is missing/,
    "long prose with outline but no tracking checkpoint must fail closed"
  );
  writeCleanState("book");
  // Outline file exists but has only a heading: still block, and say the outline is empty.
  fs.writeFileSync("book/outline/chapter-001.md", "# Chapter 1 Outline\n## Target emotion\n", "utf8");
  await assert.rejects(
    () => before("write", { path: "book/manuscript/chapter-001-opening.md" }),
    /chapter 1 outline \(book\/outline\/chapter-001\.md\) is empty/,
    "long prose with an empty outline must be blocked"
  );
  fs.writeFileSync("book/outline/chapter-001.md", OUTLINE_TEXT, "utf8");
  await before("write", { path: "book/manuscript/chapter-001-opening.md" });

  // The 2.x background service serves multiple projects in one process, so process.cwd() is not
  // the user project: the guard must rely only on ctx.location.
  process.chdir(os.tmpdir());
  try {
    await before("write", { path: "book/manuscript/chapter-001-opening.md" });
    await assert.rejects(
      () => before("write", { path: "book/manuscript/chapter-005-external.md" }),
      /chapter 5 is missing an outline \(book\/outline\/chapter-005\.md\)/,
      "project root must come from ctx.location, not process.cwd()"
    );
  } finally {
    process.chdir(tmp);
  }

  // Unexpanded shell variable: still block, but say the path was unresolved instead of falsely
  // claiming the outline is missing.
  await assert.rejects(
    () => before("shell", { command: 'PROJ=$PWD/book; cat draft.md > "$PROJ/manuscript/chapter-001-opening.md"' }),
    (error) => /unexpanded shell variable/.test(error.message) && !/missing an outline/.test(error.message),
    "shell-variable prose target must be blocked as unresolved, not as a missing outline"
  );

  fs.mkdirSync("bare/manuscript", { recursive: true });
  await expectBlocked(
    () => before("write", { path: "bare/manuscript/chapter-001-first.md" }),
    "bare long project without scaffolding must fail closed"
  );

  fs.mkdirSync("cwd-book/manuscript", { recursive: true });
  fs.mkdirSync("cwd-book/outline", { recursive: true });
  await assert.rejects(
    () =>
      before("shell", {
        command: "cat draft.md > manuscript/chapter-008-relative.md",
        workdir: path.join(tmp, "cwd-book"),
      }),
    /cwd-book\/outline/,
    "relative Shell target must resolve from the tool workdir"
  );
  await assert.rejects(
    () => before("shell", { command: "cat draft.md > manuscript/chapter-008-relative.md", workdir: "cwd-book" }),
    /cwd-book\/outline/,
    "relative workdir must resolve from the session directory"
  );
  fs.writeFileSync("cwd-book/outline/chapter-008.md", OUTLINE_TEXT, "utf8");
  writeCleanState("cwd-book", 7);
  await before("shell", {
    command: "cat draft.md > manuscript/chapter-008-relative.md",
    workdir: path.join(tmp, "cwd-book"),
  });

  fs.writeFileSync("book/manuscript/chapter-002-continue.md", "Existing prose.\n", "utf8");
  await before("edit", { path: "book/manuscript/chapter-002-continue.md" });
  // Corrupt _tracking-state.json (100% deterministic error) must still hard-block.
  fs.writeFileSync("book/tracking/_tracking-state.json", "{corrupt-json\n", "utf8");
  await assert.rejects(
    () => before("edit", { path: "book/manuscript/chapter-002-continue.md" }),
    /cannot be parsed/,
    "corrupt _tracking-state.json must still hard-block"
  );
  // Hand-editing context.md causes a revision mismatch: soft gate allows (no throw) and attaches a
  // non-blocking reminder in execute.after.
  fs.writeFileSync(
    "book/tracking/_tracking-state.json",
    JSON.stringify({ schema_version: 4, state_revision: 1, last_committed_chapter: 0 }) + "\n",
    "utf8"
  );
  await before("edit", { path: "book/manuscript/chapter-002-continue.md" });
  const revAfterOutput = await after("edit", { path: "book/manuscript/chapter-002-continue.md" }, "edit complete");
  assert.match(revAfterOutput, /Pre-write prose reminder/);
  assert.match(revAfterOutput, /does not match state_revision/);

  // Previous chapter with possible AI-tell + chapter jump: both soft-gate allowed (no throw) and
  // attach reminders in execute.after.
  writeCleanState("book", 1);
  fs.writeFileSync(
    "book/manuscript/chapter-001-opening.md",
    `${"The streetlights flickered on one by one. ".repeat(20)}\nHis voice was low, yet it filled the whole hall.\nShe said quietly, but the back row heard her.\nHe closed the door.\n`,
    "utf8"
  );
  fs.writeFileSync("book/outline/chapter-006.md", OUTLINE_TEXT, "utf8");
  await before("write", { path: "book/manuscript/chapter-006-jump.md" });
  const jumpAfterOutput = await after("write", { path: "book/manuscript/chapter-006-jump.md" }, "write complete");
  assert.match(jumpAfterOutput, /Pre-write prose reminder/);
  assert.match(jumpAfterOutput, /intentionally skipped a chapter/);
  fs.writeFileSync("book/outline/chapter-002.md", OUTLINE_TEXT, "utf8");
  fs.unlinkSync("book/manuscript/chapter-002-continue.md");
  await before("write", { path: "book/manuscript/chapter-002-continue.md" });
  const toxicAfterOutput = await after("write", { path: "book/manuscript/chapter-002-continue.md" }, "write complete");
  assert.match(toxicAfterOutput, /Pre-write prose reminder/);
  assert.match(toxicAfterOutput, /possible AI-tell soft matches/);
  fs.writeFileSync("book/manuscript/chapter-002-continue.md", "Existing prose.\n", "utf8");
  writeCleanState("book", 3);

  await assert.rejects(
    () => before("shell", { command: "cat draft.md > book/manuscript/chapter-003-bypass.md" }),
    /Blocked prose write[\s\S]*Detected prose write target from Shell command/,
    "shell redirect must be blocked without claiming the static parser is unbypassable"
  );
  await before("shell", { command: "grep 'book/manuscript/chapter-003-bypass.md' notes.md" });

  // patch is an OpenCode edit-class tool; some models expose only patch and hide write/edit:
  // both the guard and the after-write fallback must recognize it.
  const addPatch = (target) =>
    `*** Begin Patch\n*** Add File: ${target}\n+First sentence of prose.\n*** End Patch\n`;
  await expectBlocked(
    () => before("patch", { patchText: addPatch("book/manuscript/chapter-004-patch.md") }),
    "patch must not bypass the outline guard"
  );
  fs.writeFileSync("book/outline/chapter-004.md", OUTLINE_TEXT, "utf8");
  await before("patch", { patchText: addPatch("book/manuscript/chapter-004-patch.md") });

  // *** Move to: is patch's move/rename form; the on-disk target is the destination. Target
  // extraction forms (Delete+Move, moving out of manuscript/, pure Delete) live in
  // test-story-hook-core.mjs; here we verify the plugin passes patchText to the core and blocks
  // using the destination chapter number (the source draft.md is not prose and should not decide).
  const movePatch = (source, destination) =>
    `*** Begin Patch\n*** Update File: ${source}\n*** Move to: ${destination}\n+First sentence of prose.\n*** End Patch\n`;
  await assert.rejects(
    () => before("patch", { patchText: movePatch("draft.md", "book/manuscript/chapter-009-move.md") }),
    /Blocked prose write[\s\S]*chapter 9 is missing an outline/,
    "patch *** Move to: must decide using the destination chapter number"
  );

  fs.mkdirSync("short", { recursive: true });
  fs.writeFileSync("short/setting.md", "# Setting\n", "utf8");
  await expectBlocked(
    () => before("write", { path: "short/draft.md" }),
    "new short prose without section outline"
  );
  fs.writeFileSync("short/section-outline.md", "# Section Outline\n", "utf8");
  await before("write", { path: "short/draft.md" });

  fs.writeFileSync(
    "book/manuscript/chapter-001-opening.md",
    `${"The streetlights flickered on one by one. ".repeat(30)}\nTODO fill in this scene`,
    "utf8"
  );
  const afterOutput = await after("write", { path: "book/manuscript/chapter-001-opening.md" }, "write complete");
  assert.match(afterOutput, /^write complete\n\n/);
  assert.match(afterOutput, /Prose fallback check/);
  assert.match(afterOutput, /placeholder marker \(TODO\/TBD\)/);

  // When content is a structured array, append a text part without rewriting existing entries.
  const structured = await after("write", { path: "book/manuscript/chapter-001-opening.md" }, [
    { type: "text", text: "write complete" },
  ]);
  assert.equal(structured[0].text, "write complete");
  assert.match(structured.at(-1).text, /Prose fallback check/);

  fs.writeFileSync("notes.md", "TODO\n", "utf8");
  assert.equal(await after("write", { path: "notes.md" }, "unchanged"), "unchanged");

  fs.writeFileSync(
    "book/manuscript/chapter-004-patch.md",
    `${"The streetlights flickered on one by one. ".repeat(30)}\nTODO fill in this scene`,
    "utf8"
  );
  const patchAfterOutput = await after(
    "patch",
    { patchText: addPatch("book/manuscript/chapter-004-patch.md") },
    "patch applied"
  );
  assert.match(patchAfterOutput, /Prose fallback check/);
  assert.match(patchAfterOutput, /placeholder marker \(TODO\/TBD\)/);

  assert.equal(await after("patch", { patchText: addPatch("notes.md") }, "unchanged"), "unchanged");

  // Move-style patch after-write fallback: must scan the destination chapter. When only
  // Add/Update File is recognized, the target extraction returns draft.md here and an entire
  // chapter moved into manuscript/ with a TODO passes silently.
  fs.writeFileSync(
    "book/manuscript/chapter-009-move.md",
    `${"The streetlights flickered on one by one. ".repeat(30)}\nTODO fill in this scene`,
    "utf8"
  );
  const moveAfterOutput = await after(
    "patch",
    { patchText: movePatch("draft.md", "book/manuscript/chapter-009-move.md") },
    "patch applied"
  );
  assert.match(moveAfterOutput, /Prose fallback check \(book\/manuscript\/chapter-009-move\.md\)/);
  assert.match(moveAfterOutput, /placeholder marker \(TODO\/TBD\)/);

  // Shell redirect prose write after-check: scans the on-disk target like write/edit/patch.
  const shellAfterOutput = await after(
    "shell",
    { command: "cat draft.md > book/manuscript/chapter-001-opening.md" },
    "shell write complete"
  );
  assert.match(shellAfterOutput, /Prose fallback check \(book\/manuscript\/chapter-001-opening\.md\)/);
  assert.match(shellAfterOutput, /placeholder marker \(TODO\/TBD\)/);
  assert.equal(await after("shell", { command: "ls -la" }, "unchanged"), "unchanged");

  // Failed tool calls do not run the after-write fallback: result stays as-is.
  const failed = { tool: "write", input: { path: "book/manuscript/chapter-001-opening.md" }, status: "error", error: { message: "x" } };
  await hooks.tool["execute.after"](failed);
  assert.equal(failed.result, undefined);

  // Non-write tools must return before dispatch without forking git rev-parse (the plugin is
  // resident in the OpenCode server process, and this synchronous execSync would block the event
  // loop). Use a logging git shim at the front of PATH: the log must stay empty after read tools
  // and must have an entry after a write tool, so the assertion cannot become trivially true.
  if (process.platform !== "win32") {
    const shimDir = path.join(tmp, "bin");
    const gitLog = path.join(tmp, "git-calls.log");
    fs.mkdirSync(shimDir, { recursive: true });
    fs.writeFileSync(
      path.join(shimDir, "git"),
      `#!/bin/sh\nprintf '%s\\n' "$*" >> ${JSON.stringify(gitLog)}\nprintf '%s\\n' ${JSON.stringify(tmp)}\n`,
      { mode: 0o755 }
    );
    const realPath = process.env.PATH;
    process.env.PATH = shimDir;
    try {
      for (const tool of ["read", "grep", "glob", "question", "subagent", "webfetch"]) {
        await before(tool, {});
      }
      assert.equal(
        fs.existsSync(gitLog),
        false,
        "non-write tools must not fork git rev-parse"
      );
      await before("write", { path: "book/manuscript/chapter-002-continue.md" });
      assert.match(
        fs.readFileSync(gitLog, "utf8"),
        /rev-parse/,
        "git shim must actually intercept projectRoot()"
      );
    } finally {
      process.env.PATH = realPath;
    }
  }

  const compact = { system: [] };
  await hooks.session.compaction(compact);
  assert(compact.system.some((part) => part.type === "text" && part.text.includes("Writing context: book/tracking/context.md")));

  // session.context: the first request of the main session injects deployment status, stale
  // agents_version notice, active book context and continuity reminders; later turns and
  // subagents skip it.
  const currentAgentsVer = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "scripts/current-contract.json"), "utf8")
  ).agents_version;
  fs.writeFileSync(".story-deployed", "target_cli: claude-code\n", "utf8");
  const subagentCtx = { sessionID: "ses_1", agent: "consistency-checker", system: [] };
  await hooks.session.context(subagentCtx);
  assert.equal(subagentCtx.system.length, 0, "subagent requests must skip main-session context injection");

  const primaryCtx = { sessionID: "ses_1", agent: "code", system: [] };
  await hooks.session.context(primaryCtx);
  assert.equal(primaryCtx.system.length, 1);
  assert.match(primaryCtx.system[0].text, /missing a numeric agents_version/);
  assert.match(primaryCtx.system[0].text, /does not include opencode/);
  assert.match(primaryCtx.system[0].text, /\[story context\] Active book: book\. Read book\/tracking\/context\.md before continuing long-form writing\./);

  const secondTurnCtx = { sessionID: "ses_1", agent: "code", system: [] };
  await hooks.session.context(secondTurnCtx);
  assert.equal(secondTurnCtx.system.length, 0, "same session must not re-inject session context on every turn");

  fs.writeFileSync(".story-deployed", `agents_version: ${currentAgentsVer - 1}\ntarget_cli: opencode\n`, "utf8");
  const staleVerCtx = { sessionID: "ses_stale", agent: "code", system: [] };
  await hooks.session.context(staleVerCtx);
  assert.match(staleVerCtx.system[0].text, new RegExp(`is older than v${currentAgentsVer}`));
  assert.match(staleVerCtx.system[0].text, /\/story-setup/);

  fs.writeFileSync(".story-deployed", `agents_version: ${currentAgentsVer + 1}\ntarget_cli: opencode\n`, "utf8");
  const futureVerCtx = { sessionID: "ses_future", agent: "code", system: [] };
  await hooks.session.context(futureVerCtx);
  assert.match(futureVerCtx.system[0].text, new RegExp(`is newer than this hook supports \\(v${currentAgentsVer}\\)`));
  assert.match(futureVerCtx.system[0].text, /Do not downgrade/);

  fs.writeFileSync(".story-deployed", `agents_version: ${currentAgentsVer}\ntarget_cli: opencode\n`, "utf8");
  const currentVerCtx = { sessionID: "ses_current", agent: "code", system: [] };
  await hooks.session.context(currentVerCtx);
  assert.ok(!currentVerCtx.system[0].text.includes(`is older than v${currentAgentsVer}`));
  assert.ok(!currentVerCtx.system[0].text.includes("is newer than this hook"));
  assert.ok(!currentVerCtx.system[0].text.includes("missing a numeric agents_version"));
  fs.unlinkSync(".story-deployed");

  // The shared core's staged commit check also invokes git. Call the real module in the deployed
  // layout directly; the proxy records and forwards, confirming the actual spawnSync options.
  const require = createRequire(import.meta.url);
  const core = require(path.join(deployDir, "lib", "story_hook_core.js"));
  core.stagedMarkdownWarnings(tmp);

  const projectRootCalls = childProcessCalls.filter(
    (call) => call.method === "execSync" && call.command === "git rev-parse --show-toplevel"
  );
  assert(projectRootCalls.length > 0, "projectRoot() must exercise execSync");
  assert(
    projectRootCalls.every((call) => call.options?.windowsHide === true),
    "projectRoot() must hide the git console window on Windows"
  );

  const tryGitCalls = childProcessCalls.filter(
    (call) => call.method === "execSync" && /^git diff --name-only(?: --cached)?$/.test(call.command)
  );
  assert.equal(tryGitCalls.length, 2, "preCompactOutput() must exercise both tryGit() calls");
  assert(
    tryGitCalls.every((call) => call.options?.windowsHide === true),
    "tryGit() must hide the git console window on Windows"
  );

  const stagedWarningCalls = childProcessCalls.filter(
    (call) => call.method === "spawnSync" && call.command === "git" && call.args?.includes("--cached")
  );
  assert.equal(stagedWarningCalls.length, 1, "stagedMarkdownWarnings() must exercise spawnSync once");
  assert.equal(
    stagedWarningCalls[0].options?.windowsHide,
    true,
    "stagedMarkdownWarnings() must hide the git console window on Windows"
  );

  // Shell git commit staged warning: execute.before captures hard-coded character attributes
  // before the commit clears the index; execute.after appends it to the tool result when the
  // pre-commit hook did not print a warning, and does not duplicate it when pre-commit did.
  fs.writeFileSync("book/manuscript/chapter-001-opening.md", "Nora's age: 18 appeared in the ledger.\n", "utf8");
  execFileSync("git", ["-C", tmp, "add", "book/manuscript/chapter-001-opening.md"]);
  await hooks.tool["execute.before"]({
    id: "call_commit_1",
    tool: "shell",
    input: { command: "git commit -m 'test commit'" },
  });
  const commitEvent = {
    id: "call_commit_1",
    tool: "shell",
    input: { command: "git commit -m 'test commit'" },
    status: "completed",
    result: { content: "[main abc1234] test commit" },
  };
  await hooks.tool["execute.after"](commitEvent);
  assert.match(commitEvent.result.content, /Story Commit Warnings/);
  assert.match(commitEvent.result.content, /prose hard-codes character attributes/);

  await hooks.tool["execute.before"]({
    id: "call_commit_2",
    tool: "shell",
    input: { command: "git commit -m 'test commit'" },
  });
  const dedupCommitEvent = {
    id: "call_commit_2",
    tool: "shell",
    input: { command: "git commit -m 'test commit'" },
    status: "completed",
    result: { content: "=== Story Commit Warnings (advisory only) ===\nexisting\n=== End Warnings ===" },
  };
  await hooks.tool["execute.after"](dedupCommitEvent);
  assert.equal(
    dedupCommitEvent.result.content.match(/Story Commit Warnings/g)?.length,
    1,
    "must not duplicate Story Commit Warnings when pre-commit hook already emitted it"
  );

  console.log("OK: OpenCode plugin guards outlines and reports after-write findings behaviorally");
} finally {
  childProcess.execSync = originalExecSync;
  childProcess.spawnSync = originalSpawnSync;
  syncBuiltinESMExports();
  process.chdir(originalCwd);
  fs.rmSync(tmp, { recursive: true, force: true });
}
