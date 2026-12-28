#!/usr/bin/env node
// check-doc-budget.mjs - hot-path document budget guard (prevents silent growth of skill / agent templates)
//
// Metric: character count after stripping all whitespace. English letters and punctuation both count; editing punctuation/line breaks/indentation does not change the reading.
// paths are registered per "one call of one role":
//   files      unconditionally read; writing `file#section heading` counts only that section (until the next heading of the same or higher level; # inside code fences is ignored).
//   generated  task packs assembled by a script: run the script as `--project <temp dir> <args>`, read the brief file and character count from its JSON output, strip the repo root, and count.
//   branches   conditional reads, exclusive by default: each branch = base + branch files, each checked against its own budget.
//   stacking   branches that can stack in one call: each slot in slots takes at most one branch; enumerate all combinations and check the worst against stacking.budget.
//   path_ceiling.limit is the per-call hard ceiling (35000 since v0.8.2); exemptions go only in path_ceiling.exempt with a written reason.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
let repoRoot = path.resolve(SCRIPT_DIR, "..");
let manifestPath = path.join(SCRIPT_DIR, "doc-budget.json");

const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (arg === "--root") {
    if (i + 1 >= argv.length) {
      console.log("FAIL: --root requires a path");
      process.exit(2);
    }
    repoRoot = path.resolve(argv[++i]);
  } else if (arg === "--manifest") {
    if (i + 1 >= argv.length) {
      console.log("FAIL: --manifest requires a path");
      process.exit(2);
    }
    manifestPath = path.resolve(argv[++i]);
  } else if (arg === "-h" || arg === "--help") {
    console.log("Usage: node scripts/check-doc-budget.mjs [--root DIR] [--manifest FILE]");
    process.exit(0);
  } else {
    console.log(`FAIL: unknown argument: ${arg}`);
    process.exit(2);
  }
}

if (!fs.existsSync(manifestPath) || !fs.statSync(manifestPath).isFile()) {
  console.log(`FAIL: budget manifest missing: ${manifestPath}`);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

const fail = [];
const note = [];
const strip = (text) => text.replace(/\s/g, "").length;

// Take "file#section": from the heading line to the next same-or-higher heading (skip lines inside code fences).
const sectionOf = (text, anchor) => {
  const lines = text.split("\n");
  let fence = false;
  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const m = line.match(/^(#{1,6})\s+(.*)$/);
    if (!m) continue;
    if (start >= 0 && m[1].length <= level) return lines.slice(start, i).join("\n");
    if (start < 0 && m[2].trim().startsWith(anchor)) {
      start = i;
      level = m[1].length;
    }
  }
  return start >= 0 ? lines.slice(start).join("\n") : null;
};

// Reading: null = file does not exist; undefined = section not found (both error, never silently 0).
const cache = new Map();
const weigh = (entry) => {
  if (cache.has(entry)) return cache.get(entry);
  const hash = entry.indexOf("#");
  const rel = hash >= 0 ? entry.slice(0, hash) : entry;
  const abs = path.join(repoRoot, rel);
  let value = null;
  if (fs.existsSync(abs)) {
    const text = fs.readFileSync(abs, "utf8");
    if (hash < 0) value = strip(text);
    else {
      const body = sectionOf(text, entry.slice(hash + 1));
      value = body === null ? undefined : strip(body);
    }
  }
  cache.set(entry, value);
  return value;
};

let python = null;
const findPython = () => {
  if (python) return python;
  for (const [cmd, pre] of [
    ["python3", []],
    ["python", []],
    ["py", ["-3"]],
  ]) {
    const probe = spawnSync(cmd, [...pre, "--version"], { encoding: "utf8", windowsHide: true });
    if (probe.status === 0) {
      python = [cmd, pre];
      return python;
    }
  }
  return null;
};

// Task pack assembled by a script: run once to obtain characters; a failed pack assembly or unrecognized output errors.
const generatedWeight = (gen) => {
  const key = `gen:${gen.script} ${(gen.args || []).join(" ")}`;
  if (cache.has(key)) return cache.get(key);
  let value;
  const isNode = gen.script.endsWith(".js") || gen.script.endsWith(".mjs");
  const py = isNode ? null : findPython();
  const script = path.join(repoRoot, gen.script);
  if (!isNode && !py) value = { error: "Python 3 not found (tried python3, python, py -3 in order)" };
  else if (!fs.existsSync(script)) value = { error: `pack-assembly script does not exist: ${gen.script}` };
  else {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "doc-budget-"));
    const [cmd, pre] = isNode ? [process.execPath, []] : py;
    const run = spawnSync(cmd, [...pre, script, "--project", tmp, ...(gen.args || [])], {
      encoding: "utf8",
      windowsHide: true,
    });
    const last = (run.stdout || "").trim().split("\n").pop() || "";
    let chars = null;
    try {
      const out = JSON.parse(last);
      chars = out.characters;
      // The pack contains absolute paths to reference files; strip the repo root before counting so the result is identical across machines.
      if (Number.isInteger(chars) && out.brief && fs.existsSync(out.brief)) {
        chars = strip(fs.readFileSync(out.brief, "utf8").split(repoRoot + path.sep).join(""));
      }
    } catch {
      chars = null;
    }
    fs.rmSync(tmp, { recursive: true, force: true });
    value =
      run.status === 0 && Number.isInteger(chars)
        ? chars
        : {
            error: `pack-assembly script ${gen.script} ${(gen.args || []).join(" ")} did not return characters (exit ${run.status}): ${(run.stderr || last).trim().slice(0, 200)}`,
          };
  }
  cache.set(key, value);
  return value;
};

console.log("Hot-path document budget");
console.log("".padEnd(78, "-"));
console.log("   used /  budget  left  file");

for (const entry of manifest.files) {
  const used = weigh(entry.path);
  if (used === null || used === undefined) {
    fail.push(`registered budget file does not exist: ${entry.path} (update doc-budget.json after renaming/deleting)`);
    continue;
  }
  const left = entry.budget - used;
  const mark = left < 0 ? "OVER" : "ok";
  console.log(
    `  ${String(used).padStart(6)} / ${String(entry.budget).padStart(6)} ${String(left).padStart(6)}  ${entry.path}  [${mark}]`
  );
  if (left < 0) {
    fail.push(`${entry.path} is over budget by ${-left} chars (${used} > ${entry.budget}): ${entry.why}`);
  } else if (left >= Math.ceil(entry.budget * 0.05)) {
    note.push(
      `${entry.path} is ${left} chars under budget; lower budget to ${Math.ceil(used / 100) * 100} to lock in this trim`
    );
  }
}

console.log("");
console.log("Registered path totals (excluding project material and unregistered conditional items)");
console.log("".padEnd(78, "-"));

const ceiling = manifest.path_ceiling || null;
if (ceiling && !(Number.isFinite(ceiling.limit) && ceiling.limit > 0)) {
  fail.push(
    `path_ceiling.limit is missing or not a positive number (currently ${JSON.stringify(ceiling.limit)}) - a typo would silently disable the hard ceiling`
  );
}
const ceilingOn = ceiling && Number.isFinite(ceiling.limit) && ceiling.limit > 0;
const exemptGroups = new Set((ceiling && ceiling.exempt) || []);

// What one call reads: a file counts once; when the whole file is read its sections do not count again.
const total = (entries, generated, label) => {
  const set = [...new Set(entries)];
  const whole = new Set(set.filter((e) => !e.includes("#")));
  let sum = 0;
  let broken = false;
  for (const entry of set) {
    const hash = entry.indexOf("#");
    if (hash >= 0 && whole.has(entry.slice(0, hash))) continue;
    const used = weigh(entry);
    if (used === null) {
      fail.push(`path "${label}": registered file does not exist: ${entry.split("#")[0]}`);
      broken = true;
      continue;
    }
    if (used === undefined) {
      fail.push(`path "${label}": registered section not found: ${entry}`);
      broken = true;
      continue;
    }
    sum += used;
  }
  for (const gen of generated) {
    const used = generatedWeight(gen);
    if (typeof used !== "number") {
      fail.push(`path "${label}": ${used.error}`);
      broken = true;
      continue;
    }
    sum += used;
  }
  return broken ? null : sum;
};

const checkPath = (label, budget, entries, generated, group) => {
  const sum = total(entries, generated, label);
  if (sum === null) return;
  const left = budget - sum;
  const exempt = ceilingOn && exemptGroups.has(group);
  console.log(
    `  ${String(sum).padStart(6)} / ${String(budget).padStart(6)} ${String(left).padStart(6)}  ${label}  [${left < 0 ? "OVER" : "ok"}${exempt ? ", ceiling-exempt" : ""}]`
  );
  if (left < 0) {
    fail.push(`path "${label}" is over budget by ${-left} chars (${sum} > ${budget})`);
  }
  if (ceilingOn && !exempt && (sum > ceiling.limit || budget > ceiling.limit)) {
    fail.push(
      `path "${label}" exceeds hard ceiling ${ceiling.limit} chars (actual ${sum}, budget ${budget}): ${ceiling.why}`
    );
  }
};

const AGENT_DIR = "skills/story-setup/references/templates/agents";
const preloads = (rel) => {
  const abs = path.join(repoRoot, rel);
  if (!fs.existsSync(abs)) return null;
  const head = fs.readFileSync(abs, "utf8").split(/^---\s*$/m)[1] || "";
  const inline = head.match(/^skills:[ \t]*\[([^\]]*)\]/m);
  if (inline) return inline[1].split(",").map((s) => s.trim()).filter(Boolean);
  const block = head.match(/^skills:[ \t]*\r?\n((?:[ \t]+-[^\n]*\n?)+)/m);
  if (block) return block[1].split("\n").map((s) => s.replace(/^[ \t]+-[ \t]*/, "").trim()).filter(Boolean);
  if (/^skills:/m.test(head)) {
    fail.push(`${rel} has an unrecognized skills preload form; use skills: [a, b] or one - a per line`);
  }
  return [];
};

const MAX_COMBOS = 4096;
const agentPaths = new Set();
for (const group of manifest.paths || []) {
  let files = group.files || [];
  const generated = group.generated || [];
  if (group.agent) {
    agentPaths.add(group.agent);
    const skills = preloads(group.agent);
    if (skills === null) {
      fail.push(`path "${group.label}": registered agent does not exist: ${group.agent}`);
      continue;
    }
    files = [group.agent, ...files, ...skills.map((name) => `skills/${name}/SKILL.md`)];
  }
  if (group.branches) {
    for (const branch of group.branches) {
      checkPath(
        `${group.label} (${branch.label})`,
        branch.budget,
        [...files, ...branch.files],
        generated,
        group.label
      );
    }
  } else {
    checkPath(group.label, group.budget, files, generated, group.label);
  }
  if (!group.stacking) continue;

  const byLabel = new Map((group.branches || []).map((b) => [b.label, b]));
  const slots = group.stacking.slots || [];
  const seen = new Set();
  let bad = false;
  for (const slot of slots) {
    for (const name of slot) {
      if (!byLabel.has(name)) {
        fail.push(`path "${group.label}": stacking lists an unknown branch: ${name}`);
        bad = true;
      }
      if (seen.has(name)) {
        fail.push(
          `path "${group.label}": stacking branch "${name}" appears in two slots (branches in a slot are exclusive; a branch belongs to one slot only)`
        );
        bad = true;
      }
      seen.add(name);
    }
  }
  if (!Number.isFinite(group.stacking.budget)) {
    fail.push(`path "${group.label}": stacking is missing budget`);
    bad = true;
  }
  const combos = slots.reduce((n, slot) => n * (slot.length + 1), 1);
  if (combos > MAX_COMBOS) {
    fail.push(`path "${group.label}": stacking has ${combos} combinations, over ${MAX_COMBOS}; split the slots`);
    bad = true;
  }
  if (bad || slots.length === 0) continue;

  let worst = null;
  const walk = (i, chosen) => {
    if (i === slots.length) {
      const sum = total(
        [...files, ...chosen.flatMap((name) => byLabel.get(name).files)],
        generated,
        group.label
      );
      if (
        sum !== null &&
        (worst === null ||
          sum > worst.sum ||
          (sum === worst.sum && chosen.length > worst.chosen.length))
      ) {
        worst = { sum, chosen: [...chosen] };
      }
      return;
    }
    walk(i + 1, chosen);
    for (const name of slots[i]) walk(i + 1, [...chosen, name]);
  };
  walk(0, []);
  if (worst === null) continue;

  const label = `${group.label} (worst stacking: ${worst.chosen.join(" + ") || "none"})`;
  const left = group.stacking.budget - worst.sum;
  const exempt = ceilingOn && exemptGroups.has(group.label);
  console.log(
    `  ${String(worst.sum).padStart(6)} / ${String(group.stacking.budget).padStart(6)} ${String(left).padStart(6)}  ${label}  [${left < 0 ? "OVER" : "ok"}${exempt ? ", ceiling-exempt" : ""}]`
  );
  if (left < 0) {
    fail.push(`path "${label}" is over budget by ${-left} chars (${worst.sum} > ${group.stacking.budget})`);
  }
  if (ceilingOn && !exempt && (worst.sum > ceiling.limit || group.stacking.budget > ceiling.limit)) {
    fail.push(
      `path "${label}" exceeds hard ceiling ${ceiling.limit} chars (actual ${worst.sum}, budget ${group.stacking.budget}): ${ceiling.why}`
    );
  }
}

const agentDir = path.join(repoRoot, AGENT_DIR);
if (ceiling) {
  const labels = new Set((manifest.paths || []).map((g) => g.label));
  for (const name of exemptGroups) {
    if (!labels.has(name)) fail.push(`path_ceiling.exempt lists an unknown path: ${name}`);
  }
}
if (fs.existsSync(agentDir)) {
  for (const name of fs.readdirSync(agentDir).filter((n) => n.endsWith(".md")).sort()) {
    const rel = `${AGENT_DIR}/${name}`;
    const skills = preloads(rel) || [];
    if (skills.length && !agentPaths.has(rel)) {
      fail.push(
        `${rel} preloads ${skills.join(", ")} but has no registered agent path - preloaded content enters every call of that agent and must count toward the budget`
      );
    }
  }
}

if (note.length) {
  console.log("");
  console.log("Notes (non-blocking):");
  for (const n of note) console.log(`  - ${n}`);
}

if (fail.length) {
  console.log("");
  console.log("FAIL: hot-path documents exceed budget");
  for (const f of fail) console.log(`  - ${f}`);
  console.log("");
  console.log("Handling order: (1) first look for old text in the same file that can be deleted (duplicate instructions, rules already deterministically blocked by scripts,");
  console.log("design rationale narration, branches used in only very rare scenarios), delete the same amount before submitting;");
  console.log("(2) when a path exceeds budget, first check whether reads that should not co-occur are crowding one call: move rules for rare moments into a reference read at that moment,");
  console.log("or adjust the flow so they no longer co-occur; register co-occurring conditional reads in stacking instead of treating them as exclusive branches;");
  console.log("(3) if it really is a new rule that must be added, raise budget in scripts/doc-budget.json and explain in the PR why this passage is worth paying in every session of every user.");
  if (ceilingOn) {
    console.log(`the hard ceiling per call is ${ceiling.limit} chars (path_ceiling.limit); budgets cannot exceed it;`);
    console.log("paths that truly need to exceed it may only be listed in path_ceiling.exempt with the reason written in why.");
  }
  process.exit(1);
}

console.log("");
console.log("Result: hot-path document budget check passed");
