#!/usr/bin/env node
// setup-cdp-chrome.js
// Prepare a Chrome environment with CDP (Chrome DevTools Protocol) debugging enabled (cross-platform).
// With this script, agent-browser can reuse the user's Chrome login session.
//
// Usage:
//   node setup-cdp-chrome.js [port] [options]
//
// Options:
//   --detect-only            Probe the current state only (structured output); modify nothing
//   --yes                    Confirm killing existing Chrome processes and skip the interactive prompt
//   --reset                  Wipe ~/chrome-debug-profile and copy it again
//   --profile <name>         Use the specified Chrome profile (default: Default)
//   --dry-run                Print the actions that would run without executing them
//
// Notes: when the CDP port is already listening, the script reuses existing Chrome and exits 0 by default.
//        With --reset or an explicit --profile it does not reuse — those arguments request a debug-profile
//        rebuild (the path to take when the login session expired), so it first closes existing Chrome
//        (non-TTY runs need --yes, otherwise exit 3 with NEEDS_CONSENT).
//        The rebuild path has two hard gates: after stopping processes the port must truly stop answering
//        (otherwise abort with exit 1 before touching the profile — never delete the profile of a running
//        Chrome); and after launch it must prove that "the endpoint answering on the port is this launch
//        instance": identity is obtainable and differs from before the rebuild, the spawned process is
//        still alive, every LISTEN holder on the port is inside that process tree, and one holder carries
//        this launch's --remote-debugging-port. If any check cannot be proven (including tooling cannot
//        be queried), refuse to report success so another session is never handed out as the new browser.
//
// Exit codes:
//   0  Success / detect-only completed
//   1  General error (missing environment, timeout, etc.)
//   2  User declined (answered N in TTY mode)
//   3  Consent required but current run is non-TTY and --yes was not passed
//
// detect-only structured output (stdout, one KEY=value per line):
//   CDP_STATUS=ready|needs-setup
//   CDP_URL=...                    (only when ready)
//   BROWSER=...                    (only when ready)
//   CHROME_RUNNING=yes|no
//   CHROME_PID_COUNT=N             (only when CHROME_RUNNING=yes)

"use strict";

const { execSync, spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const net = require("net");
const os = require("os");
const path = require("path");
const readline = require("readline");

// ---------------------------------------------------------------------------
// Argument parsing
// ---------------------------------------------------------------------------

const USAGE_TEXT = [
  "Usage: node setup-cdp-chrome.js [port] [options]",
  "",
  "Options:",
  "  -h, --help               Show this help and exit",
  "  --detect-only            Probe the current state only (structured output); modify nothing",
  "  --yes, -y                Confirm killing existing Chrome processes and skip the interactive prompt",
  "  --reset                  Wipe ~/chrome-debug-profile and copy it again",
  "  --profile <name>         Use the specified Chrome profile (default: Default)",
  "  --dry-run                Print the actions that would run without executing them",
].join("\n");

const SAFE_PROFILE_RE = /^[A-Za-z0-9 ._()-]+$/;

function parseArgs(argv) {
  const flags = { dryRun: false, yes: false, detectOnly: false, reset: false };
  let profile = "Default";
  // Whether --profile was passed explicitly: the default "Default" cannot distinguish
  // "not passed" from "passed Default", and those two cases mean different things in the
  // "CDP is ready" branch (reuse vs. rebuild with the specified profile)
  let profileExplicit = false;
  let port = null;

  const setProfile = (next) => {
    if (!next || !next.trim() || next.startsWith("-")) {
      console.error("❌ --profile needs a valid name (e.g. --profile \"Profile 1\"); it cannot be missing, blank, or start with -");
      process.exit(2);
    }
    if (
      next.includes("..") ||
      next.includes("/") ||
      next.includes("\\") ||
      /^\.+$/.test(next.trim()) ||
      !SAFE_PROFILE_RE.test(next)
    ) {
      console.error(`❌ Invalid --profile name (path traversal, bare dots, or special characters are not allowed): ${next}`);
      process.exit(2);
    }
    profile = next;
    profileExplicit = true;
  };
  const setPort = (raw) => {
    if (!raw || !/^\d+$/.test(raw)) {
      console.error(`❌ Invalid port: ${raw ?? ""}. It must be an integer from 1-65535.`);
      process.exit(2);
    }
    if (port !== null) {
      console.error(`❌ Port specified more than once: ${raw}`);
      process.exit(2);
    }
    port = parseInt(raw, 10);
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--profile=")) {
      setProfile(a.slice("--profile=".length));
      continue;
    }
    if (a.startsWith("--port=")) {
      setPort(a.slice("--port=".length));
      continue;
    }
    switch (a) {
      case "-h":
      case "--help":
        console.log(USAGE_TEXT);
        process.exit(0);
      case "--dry-run": flags.dryRun = true; break;
      case "--yes": case "-y": flags.yes = true; break;
      case "--detect-only": flags.detectOnly = true; break;
      case "--reset": flags.reset = true; break;
      case "--port":
        setPort(argv[++i]);
        break;
      case "--profile":
        setProfile(argv[++i]);
        break;
      default:
        if (/^\d+$/.test(a)) {
          setPort(a);
        } else {
          console.error(`❌ Unknown or invalid argument: ${a}\n\n${USAGE_TEXT}`);
          process.exit(2);
        }
    }
  }

  if (port === null) port = 9222;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`❌ Invalid port: ${port}. It must be an integer from 1-65535.`);
    process.exit(2);
  }

  return { flags, profile, profileExplicit, port };
}

const ARGS = parseArgs(process.argv.slice(2));
const CDP_PORT = ARGS.port;
const PLATFORM = os.platform();

// ---------------------------------------------------------------------------
// Platform configuration map
// ---------------------------------------------------------------------------

const PLATFORM_CONFIG = {
  darwin: {
    chromePaths: [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ],
    profileDir: path.join(
      os.homedir(),
      "Library",
      "Application Support",
      "Google",
      "Chrome"
    ),
    findChrome() {
      for (const p of this.chromePaths) if (fs.existsSync(p)) return p;
      return null;
    },
    listChromePids() {
      try {
        const out = execSync("pgrep -x 'Google Chrome'", { encoding: "utf-8" }).trim();
        return out.split("\n").map(Number).filter((n) => n > 0);
      } catch { return []; }
    },
    killChrome() {
      try { execSync("pkill -9 -x 'Google Chrome'", { stdio: "ignore" }); } catch {}
    },
  },
  win32: {
    chromePaths: [
      path.join(process.env["PROGRAMFILES(X86)"] || "", "Google", "Chrome", "Application", "chrome.exe"),
      path.join(process.env.PROGRAMFILES || "", "Google", "Chrome", "Application", "chrome.exe"),
      path.join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe"),
    ],
    profileDir: path.join(
      process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"),
      "Google", "Chrome", "User Data"
    ),
    findChrome() {
      for (const p of this.chromePaths) if (p && fs.existsSync(p)) return p;
      return null;
    },
    listChromePids() {
      try {
        const out = execSync('tasklist /FI "IMAGENAME eq chrome.exe" /NH /FO CSV', { encoding: "utf-8" }).trim();
        return out.split("\n").map((line) => {
          const m = line.match(/"chrome.exe","(\d+)"/i);
          return m ? parseInt(m[1], 10) : 0;
        }).filter((n) => n > 0);
      } catch { return []; }
    },
    killChrome() {
      try { execSync("taskkill /F /IM chrome.exe", { stdio: "ignore" }); } catch {}
    },
  },
  linux: {
    chromePaths: [
      "/usr/bin/google-chrome-stable",
      "/usr/bin/google-chrome",
      "/opt/google/chrome/google-chrome",
    ],
    profileDir: path.join(os.homedir(), ".config", "google-chrome"),
    findChrome() {
      for (const p of this.chromePaths) if (fs.existsSync(p)) return p;
      return null;
    },
    listChromePids() {
      // Cover common Chrome process names
      const patterns = ["google-chrome-stable", "google-chrome", "chrome"];
      const pids = new Set();
      for (const pat of patterns) {
        try {
          const out = execSync(`pgrep -x ${pat}`, { encoding: "utf-8" }).trim();
          out.split("\n").map(Number).filter((n) => n > 0).forEach((n) => pids.add(n));
        } catch {}
      }
      return [...pids];
    },
    killChrome() {
      for (const pat of ["google-chrome-stable", "google-chrome", "chrome"]) {
        try { execSync(`pkill -9 -x ${pat}`, { stdio: "ignore" }); } catch {}
      }
    },
  },
};

// ---------------------------------------------------------------------------
// Helper functions
// ---------------------------------------------------------------------------

function log(msg) { console.log(msg); }
function warn(msg) { console.warn("⚠️  " + msg); }
function ok(msg) { console.log("✅ " + msg); }
function err(msg) { console.error("❌ " + msg); }

function getConfig() {
  const config = PLATFORM_CONFIG[PLATFORM];
  if (!config) {
    err(`Unsupported platform: ${PLATFORM}. Supported: darwin/win32/linux.`);
    process.exit(1);
  }
  return config;
}

/** Synchronously wait for ms milliseconds (no setTimeout / system sleep) */
function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * HTTP GET probe of the CDP endpoint. Rejects 4xx/5xx; drains the response body automatically.
 * agent:false is required — Node 19+ http.globalAgent defaults to keepAlive, so a probed socket stays in
 * the pool; this script blocks the event loop with sleepSync (waiting for exit/startup), during which the
 * server closes the connection after 5s idle and the client cannot process the FIN in time. The next probe
 * reusing that dead socket gets ECONNRESET, so "port is alive" is misread as "nobody answering". That false
 * negative would fool the port gate below, so every probe must use a fresh connection.
 */
function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: 3000, agent: false }, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => {
        if (res.statusCode >= 400) {
          reject(new Error(`HTTP ${res.statusCode}`));
        } else {
          resolve(body);
        }
      });
    });
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("timeout"));
    });
  });
}

async function probeCDP(port) {
  try {
    const version = await httpGet(`http://127.0.0.1:${port}/json/version`);
    return version;
  } catch {
    return null;
  }
}

/** Raw TCP probe: HTTP 500 or malformed JSON still means the port is occupied; it must not unlock profile destruction. */
function probeTcp(port, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    let settled = false;
    const done = (listening) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(listening);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
    socket.once("timeout", () => done(false));
  });
}

/**
 * Extract an identifier from the /json/version response that distinguishes instances.
 * Chrome generates a new browser GUID (the tail of webSocketDebuggerUrl) on every launch, which fits this.
 * Returns null if unobtainable — callers must treat null as "cannot compare", never as "same" or "different".
 */
function cdpIdentity(version) {
  if (!version) return null;
  try {
    const obj = JSON.parse(version);
    if (obj.webSocketDebuggerUrl) return String(obj.webSocketDebuggerUrl);
  } catch {}
  return null;
}

/**
 * Wait until the TCP port truly stops listening; true = port is free, false = still occupied after timeout.
 * Cannot use probeCDP: HTTP 500 or malformed responses only mean "not healthy CDP", not "port is free".
 */
async function waitForPortFree(port, maxMs = 8000, stepMs = 500, needQuiet = 2) {
  const start = Date.now();
  let quiet = 0;
  for (;;) {
    if (await probeTcp(port)) {
      quiet = 0;
    } else if (++quiet >= needQuiet) {
      return true;
    }
    if (Date.now() - start >= maxMs) return false;
    sleepSync(stepMs);
  }
}

/** Best-effort lookup of the process holding the port; diagnostic only (null when unavailable, does not affect the verdict) */
function describePortHolder(port) {
  const cmd =
    PLATFORM === "win32"
      ? `netstat -ano -p tcp | findstr LISTENING | findstr :${port}`
      : `lsof -nP -iTCP:${port} -sTCP:LISTEN`;
  try {
    const out = execSync(cmd, {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const line = out
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !/^COMMAND\s/.test(l))[0];
    return line ? line.slice(0, 200) : null;
  } catch {
    return null;
  }
}

/** Run a read-only query command and get stdout; missing command/non-zero exit/timeout all return null */
function queryStdout(cmd) {
  try {
    const out = execSync(cmd, {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
      maxBuffer: 8 * 1024 * 1024,
    });
    return typeof out === "string" ? out : String(out);
  } catch {
    return null;
  }
}

/**
 * List the PIDs of processes LISTENing on the given port.
 * Only called after CDP has answered — at that point someone must be listening, so an empty result can
 * only mean missing tooling or visibility. Always return null for "cannot tell", and never treat it as
 * "nobody is using it" to let the flow proceed.
 */
function listPortListenerPids(port) {
  const queries =
    PLATFORM === "win32"
      ? [
          {
            kind: "pid",
            cmd: `powershell -NoProfile -NonInteractive -Command "Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess"`,
          },
          {
            kind: "pid",
            cmd: `pwsh -NoProfile -NonInteractive -Command "Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess"`,
          },
          { kind: "netstat", cmd: "netstat -ano -p tcp" },
        ]
      : [
          { kind: "pid", cmd: `lsof -nP -iTCP:${port} -sTCP:LISTEN -t` },
          // lsof is often not preinstalled on Linux; fall back to ss / fuser
          { kind: "ss", cmd: `ss -H -ltnp "sport = :${port}"` },
          { kind: "pid", cmd: `fuser -n tcp ${port}` },
        ];
  for (const { kind, cmd } of queries) {
    const out = queryStdout(cmd);
    if (out === null) continue;
    const pids = new Set();
    if (kind === "netstat") {
      // Do not parse localized state text. A LISTEN row has the stable shape TCP + local port +
      // foreign port 0 + Owning PID in the last column; established connections have a non-zero foreign port.
      for (const line of out.split("\n")) {
        const fields = line.trim().split(/\s+/);
        if (fields.length < 5 || fields[0].toUpperCase() !== "TCP") continue;
        const localPort = Number((fields[1].match(/:(\d+)$/) || [])[1]);
        const foreignPort = Number((fields[2].match(/:(\d+)$/) || [])[1]);
        const pid = Number(fields[fields.length - 1]);
        if (localPort === port && foreignPort === 0 && Number.isInteger(pid) && pid > 0) {
          pids.add(pid);
        }
      }
    } else if (kind === "ss") {
      for (const m of out.matchAll(/pid=(\d+)/g)) pids.add(Number(m[1]));
    } else {
      // PowerShell OwningProcess / lsof -t / fuser: plain numeric PIDs
      for (const tok of out.split(/\s+/)) {
        const n = Number(tok);
        if (Number.isInteger(n) && n > 0) pids.add(n);
      }
    }
    const list = [...pids].filter((n) => n > 0);
    if (list.length > 0) return list;
  }
  return null;
}

/** System-wide pid -> ppid map; null when unavailable (cannot tell, not "no parent process") */
function listProcessParents() {
  const cmds =
    PLATFORM === "win32"
      ? [
          // wmic is removed on newer Windows; fall back to PowerShell CIM (tries both 5.1 and 7)
          "wmic process get ProcessId,ParentProcessId /format:csv",
          'powershell -NoProfile -NonInteractive -Command "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId | ConvertTo-Csv -NoTypeInformation"',
          'pwsh -NoProfile -NonInteractive -Command "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId | ConvertTo-Csv -NoTypeInformation"',
        ]
      : ["ps -A -o pid=,ppid="]; // accepted by both macOS(BSD) and Linux(procps)
  for (const cmd of cmds) {
    const out = queryStdout(cmd);
    if (out === null) continue;
    const map = new Map();
    if (PLATFORM === "win32") {
      // Column order differs between sources (wmic alphabetical, PowerShell Select order); locate by header
      const lines = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const head = lines.findIndex(
        (l) => /processid/i.test(l) && /parentprocessid/i.test(l)
      );
      if (head < 0) continue;
      const cols = lines[head]
        .split(",")
        .map((c) => c.replace(/"/g, "").trim().toLowerCase());
      const pidCol = cols.indexOf("processid");
      const ppidCol = cols.indexOf("parentprocessid");
      if (pidCol < 0 || ppidCol < 0) continue;
      for (const line of lines.slice(head + 1)) {
        const cells = line.split(",").map((c) => c.replace(/"/g, "").trim());
        const pid = Number(cells[pidCol]);
        const ppid = Number(cells[ppidCol]);
        if (pid > 0 && Number.isInteger(ppid)) map.set(pid, ppid);
      }
    } else {
      for (const line of out.split("\n")) {
        const m = line.trim().match(/^(\d+)\s+(\d+)$/);
        if (m) map.set(Number(m[1]), Number(m[2]));
      }
    }
    if (map.size > 0) return map;
  }
  return null;
}

/** Get the full command line of a pid; null when unavailable */
function processCommandLine(pid) {
  const cmds =
    PLATFORM === "win32"
      ? [
          `wmic process where "ProcessId=${pid}" get CommandLine /value`,
          `powershell -NoProfile -NonInteractive -Command "(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine"`,
          `pwsh -NoProfile -NonInteractive -Command "(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine"`,
        ]
      : [`ps -ww -o command= -p ${pid}`]; // -ww: do not truncate to terminal width; Chrome command lines are long
  for (const cmd of cmds) {
    const out = queryStdout(cmd);
    if (out === null) continue;
    const text =
      PLATFORM === "win32" ? out.replace(/^\s*CommandLine=/im, "") : out;
    const trimmed = text.trim();
    if (trimmed) return trimmed;
  }
  return null;
}

/** Whether pid is in rootPid's process tree (including rootPid itself); walks up via ppid */
function isInProcessTree(pid, rootPid, parents) {
  let cur = pid;
  for (let hops = 0; hops < 64; hops++) {
    if (cur === rootPid) return true;
    if (!Number.isInteger(cur) || cur <= 1) return false;
    const next = parents.get(cur);
    if (next === undefined || next === cur) return false;
    cur = next;
  }
  return false;
}

function commandLineHasArgument(commandLine, argument) {
  const escaped = argument.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[\\s"'])${escaped}(?=$|[\\s"'])`).test(commandLine);
}

/**
 * Prove the endpoint answering on the port belongs to the process spawned by this run. Two things must hold:
 *   1. Every LISTEN holder on the port is inside rootPid's process tree — Chrome spawns a separate browser
 *      process and the binary launched on macOS may re-exec, so compare the whole tree, not direct PIDs;
 *      conversely, child processes that inherit the listening fd also show up in lsof, so require "all
 *      inside the tree", not "one of them is".
 *   2. One holder in the tree actually carries this launch's --remote-debugging-port=<port> — proving the
 *      responder is the instance we configured, not some other process in the tree that grabbed the port.
 * If any step cannot be inspected, return unverifiable: fail hard rather than turn "not proven" into "proven".
 */
function verifyPortOwnedByLaunch(port, rootPid) {
  const fail = (code, lines) => ({ ok: false, code, lines: [`${code}: ${lines[0]}`, ...lines.slice(1)] });
  const unverifiable = (why) =>
    fail("CDP_OWNER_UNVERIFIABLE", [
      `Cannot confirm ownership of the LISTEN holder on port ${port} (${why}).`,
      "Refusing to report success: if this endpoint cannot be proven to belong to this launch, it cannot be handed to later collection.",
      PLATFORM === "win32"
        ? "This machine needs netstat plus wmic or PowerShell to inspect process ownership."
        : "This machine needs lsof (or ss / fuser) plus ps to inspect process ownership.",
      `Fix: install the tools above and rerun, or manually confirm that ${port} is served by the Chrome instance just launched.`,
    ]);

  if (!rootPid) return unverifiable("spawn returned no pid");
  const listeners = listPortListenerPids(port);
  if (!listeners) return unverifiable("cannot find the process listening on the port");

  // No need to read the process table when the holder is the spawned pid — the most common
  // shape (Chrome's browser process is the one we launched) then needs nothing beyond wmic/ps
  let outside = listeners.filter((pid) => pid !== rootPid);
  if (outside.length > 0) {
    const parents = listProcessParents();
    if (!parents) return unverifiable("cannot read the process table (pid/ppid)");
    outside = outside.filter((pid) => !isInProcessTree(pid, rootPid, parents));
  }
  if (outside.length > 0) {
    const holder = describePortHolder(port);
    return fail("CDP_PORT_NOT_OURS", [
      `LISTEN holder on port ${port} (pid ${outside.join(", ")}) is not in this launch's process tree (root pid ${rootPid}).`,
      "Refusing to report success: another process owns the port; going further would read someone else's session on every collection.",
      ...(holder ? [`Holder: ${holder}`] : []),
      `Fix: stop the process using ${port} and rerun, or switch to another port.`,
    ]);
  }

  const marker = `--remote-debugging-port=${port}`;
  let sawCommandLine = false;
  for (const pid of listeners) {
    const cmdline = processCommandLine(pid);
    if (cmdline === null) continue;
    sawCommandLine = true;
    if (commandLineHasArgument(cmdline, marker)) return { ok: true, pids: listeners, pid };
  }
  if (!sawCommandLine) return unverifiable("cannot read the holder's command line");
  return fail("CDP_OWNER_NOT_LAUNCHED_INSTANCE", [
    `LISTEN holder on port ${port} (pid ${listeners.join(", ")}) is in this launch's process tree, but none carries ${marker}.`,
    "Refusing to report success: the responder is not the Chrome launched by this run, but another process in the same tree that took the port.",
    `Fix: confirm ${port} is not taken by another process, or rerun on a different port.`,
  ]);
}

/** Whether the spawned Chrome process is still alive (exitCode/signalCode are authoritative; kill(pid,0) fallback) */
function isChildAlive(child) {
  if (!child || !child.pid) return false;
  if (child.exitCode !== null || child.signalCode !== null) return false;
  try {
    process.kill(child.pid, 0);
    return true;
  } catch {
    return false;
  }
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Terminate only the process tree launched by this run; never call global killChrome and take down the user's other windows. */
function terminateLaunchTree(rootPid) {
  if (!Number.isInteger(rootPid) || rootPid <= 0) return;
  if (PLATFORM === "win32") {
    try {
      execSync(`taskkill /F /T /PID ${rootPid}`, { stdio: "ignore" });
    } catch {}
    return;
  }

  const parents = listProcessParents();
  const tree = [];
  if (parents) {
    for (const pid of parents.keys()) {
      if (pid !== process.pid && isInProcessTree(pid, rootPid, parents)) tree.push(pid);
    }
  }
  if (!tree.includes(rootPid)) tree.push(rootPid);

  // Stop descendants first and the launcher last, so a detached listener is not reparented and loses ownership after its parent dies.
  const depth = (pid) => {
    let current = pid;
    for (let hops = 0; hops < 64; hops++) {
      if (current === rootPid) return hops;
      const next = parents?.get(current);
      if (!next || next === current) return -1;
      current = next;
    }
    return -1;
  };
  tree.sort((left, right) => depth(right) - depth(left));
  for (const pid of tree) {
    try { process.kill(pid, "SIGTERM"); } catch {}
  }
  sleepSync(200);
  for (const pid of tree) {
    if (!isPidAlive(pid)) continue;
    try { process.kill(pid, "SIGKILL"); } catch {}
  }
}

/** Copy a file (swallow ENOENT; other errors warn once for troubleshooting) */
function copyFileSafe(src, dest) {
  try {
    fs.copyFileSync(src, dest);
    return true;
  } catch (e) {
    if (e.code !== "ENOENT") {
      warn(`Copy failed: ${src} -> ${dest} (${e.code || e.message})`);
    }
    return false;
  }
}

/** Recursively copy a directory */
function copyDirRecursive(src, dest) {
  fs.cpSync(src, dest, { recursive: true, force: true });
}

/** Recursively delete a directory */
function rmDirSafe(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

/**
 * Refresh login-related files (used on the incremental path when debugProfile already exists).
 * Tries both Default/Cookies and Default/Network/Cookies that Chrome may currently use,
 * including -journal / -wal / -shm sidecar files and Google account login data.
 */
function refreshAuthFiles(srcDefault, destDefault) {
  const bases = [
    "Cookies",
    "Login Data",
    "Login Data For Account",
    "Web Data",
    path.join("Network", "Cookies"),
  ];
  const suffixes = ["", "-journal", "-wal", "-shm"];
  let copied = 0;
  for (const base of bases) {
    for (const suffix of suffixes) {
      const rel = `${base}${suffix}`;
      const src = path.join(srcDefault, rel);
      if (!fs.existsSync(src)) continue;
      const dest = path.join(destDefault, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      if (copyFileSafe(src, dest)) copied++;
    }
  }
  return copied;
}

/** Clear Chrome singleton locks so a previous crash does not break the next launch */
function clearSingletonLocks(profileDir) {
  const names = ["SingletonLock", "SingletonCookie", "SingletonSocket"];
  for (const n of names) {
    try { fs.unlinkSync(path.join(profileDir, n)); } catch {}
  }
}

/** Wait until the Chrome PID list is empty */
function waitForChromeExit(config, maxMs = 8000, stepMs = 500) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    if (config.listChromePids().length === 0) return true;
    sleepSync(stepMs);
  }
  return false;
}

/** Interactive TTY prompt */
function promptYesNo(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(/^y(es)?$/i.test((answer || "").trim()));
    });
  });
}

// ---------------------------------------------------------------------------
// detect-only mode
// ---------------------------------------------------------------------------

async function runDetectOnly(config) {
  const version = await probeCDP(CDP_PORT);
  if (version) {
    log("CDP_STATUS=ready");
    log(`CDP_URL=http://127.0.0.1:${CDP_PORT}/json/version`);
    // Try to extract the browser version from JSON (best effort)
    try {
      const obj = JSON.parse(version);
      if (obj.Browser) log(`BROWSER=${obj.Browser}`);
    } catch {}
    process.exit(0);
  }
  log("CDP_STATUS=needs-setup");
  const pids = config.listChromePids();
  if (pids.length > 0) {
    log("CHROME_RUNNING=yes");
    log(`CHROME_PID_COUNT=${pids.length}`);
  } else {
    log("CHROME_RUNNING=no");
  }
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Consent flow: returns true to continue, false when the user declines
// ---------------------------------------------------------------------------

async function ensureConsentToKill(pids) {
  if (pids.length === 0) return true;
  if (ARGS.flags.yes) return true;

  // Non-TTY: refuse to kill processes silently; give the caller (Claude / upper script) a clear signal
  if (!process.stdin.isTTY) {
    err(`NEEDS_CONSENT: ${pids.length} running Chrome process(es) will be killed.`);
    err(`Pass --yes to confirm (after asking the user), or stop Chrome manually first.`);
    process.exit(3);
  }

  // TTY: interactive prompt
  warn(`${pids.length} running Chrome process(es) detected.`);
  warn("Continuing will kill them; unsaved work in regular Chrome may be lost.");
  return promptYesNo("Continue? [y/N] ");
}

// ---------------------------------------------------------------------------
// Main flow
// ---------------------------------------------------------------------------

async function main() {
  const config = getConfig();
  const debugProfile = path.join(os.homedir(), "chrome-debug-profile");

  // 1) Locate the Chrome executable (detect-only also needs profileDir)
  const chromePath = config.findChrome();

  // detect-only: modify no state
  if (ARGS.flags.detectOnly) {
    if (!chromePath) {
      log("CDP_STATUS=needs-setup");
      log("CHROME_INSTALLED=no");
      process.exit(0);
    }
    return runDetectOnly(config);
  }

  log("=== Preparing CDP Chrome environment ===");
  log(`Platform: ${PLATFORM} | CDP port: ${CDP_PORT} | profile: ${ARGS.profile}`);

  if (!chromePath) {
    err("Google Chrome not found. Make sure it is installed.");
    err(`Searched paths: ${JSON.stringify(config.chromePaths, null, 2)}`);
    process.exit(1);
  }
  log(`Chrome path: ${chromePath}`);

  // 2) dry-run: print the plan before any side effect (including "reuse existing CDP") so the user sees the real steps
  const defaultProfile = path.join(config.profileDir, ARGS.profile);
  const hasProfile = fs.existsSync(defaultProfile);

  if (ARGS.flags.dryRun) {
    const cdpAlive = !!(await probeCDP(CDP_PORT));
    const tcpOccupied = await probeTcp(CDP_PORT);
    // --reset / explicit --profile skip reuse (see step 3 below); dry-run must say so honestly
    const willReuse = cdpAlive && !ARGS.flags.reset && !ARGS.profileExplicit;
    const cdpNote = !tcpOccupied
      ? "not listening"
      : !cdpAlive
        ? "TCP listener present, but not healthy CDP (a real run would fail hard before touching the profile)"
      : willReuse
        ? "ready (a real run reuses it directly)"
        : "ready (but --reset/--profile was passed; a real run rebuilds instead of reusing)";
    log(`Chrome profile: ${defaultProfile} (${hasProfile ? "exists" : "missing"})`);
    log(`CDP port ${CDP_PORT}: ${cdpNote}`);
    const runningPids = config.listChromePids();
    log(`Detected ${runningPids.length} Chrome process(es)`);
    log("\n--- dry-run mode: print actions only, do not execute ---");
    if (willReuse) {
      log("0. CDP is ready; a real run reuses it and exits 0 (the following steps are for reference only)");
    } else if (cdpAlive) {
      log("0. CDP is ready, but --reset/--profile was passed: a real run does not reuse and rebuilds as follows");
    }
    // Step numbers follow the real execution order: stop processes, confirm port is free, then touch the profile dir
    let stepNo = 0;
    const step = (msg) => log(`${++stepNo}. ${msg}`);
    if (runningPids.length > 0) {
      step(`${ARGS.flags.yes ? "(consent already given) " : "after asking for consent, "}kill ${runningPids.length} Chrome process(es)`);
    } else {
      step("no Chrome processes; nothing to kill");
    }
    step(`confirm port ${CDP_PORT} is free via TCP (abort if anything still listens: do not delete profile, do not launch)`);
    if (ARGS.flags.reset) step(`delete ${debugProfile}`);
    if (hasProfile) {
      step(`copy profile: ${defaultProfile} -> ${debugProfile}/Default`);
    } else {
      step("⚠️ no user profile found; launching with an empty profile");
    }
    step("clear SingletonLock / SingletonCookie / SingletonSocket");
    step("launch Chrome (127.0.0.1 only, with --remote-allow-origins=*, --no-first-run, etc.)");
    step(
      `verify http://127.0.0.1:${CDP_PORT}/json/version comes from this launch` +
        " (identity obtainable and changed + process alive + LISTEN holder in this process tree)"
    );
    ok("dry-run complete.");
    process.exit(0);
  }

  // 3) If CDP is ready -> reuse and exit. But --reset / explicit --profile mean "rebuild the debug profile":
  //    the documented path when login state expired is --reset, and CDP is alive at that moment (the expiry
  //    is discovered inside that session). Reusing would silently drop those arguments and still exit 0
  //    reporting "success". So these two cases do not reuse; continue to rebuild.
  const existing = await probeCDP(CDP_PORT);
  const portWasListening = await probeTcp(CDP_PORT);
  if (existing) {
    if (!ARGS.flags.reset && !ARGS.profileExplicit) {
      ok("CDP is ready; reusing existing Chrome.");
      log(existing.split("\n").slice(0, 5).join("\n"));
      process.exit(0);
    }
    const requested = ARGS.flags.reset ? "--reset" : `--profile ${ARGS.profile}`;
    warn(`CDP port ${CDP_PORT} is already listening, but ${requested} was passed: not reusing; closing existing Chrome and rebuilding the debug profile.`);
  }
  // Identity of the instance before rebuild: step 10 uses it to prove "this is a newly launched instance", not just "someone answered"
  const staleIdentity = cdpIdentity(existing);

  if (!hasProfile) {
    err(`Chrome profile not found: ${defaultProfile}`);
    err("Make sure Google Chrome is installed and has been used at least once, or pass --profile <name> for another profile.");
    process.exit(1);
  }

  // 4) Consent flow: get consent first if any Chrome processes will be killed
  const runningPids = config.listChromePids();
  const consented = await ensureConsentToKill(runningPids);
  if (!consented) {
    err("User declined; aborted.");
    process.exit(2);
  }

  // 5) Kill existing Chrome processes and wait for exit
  if (runningPids.length > 0) {
    log(`Stopping ${runningPids.length} Chrome process(es)...`);
    config.killChrome();
    if (!waitForChromeExit(config, 6000)) {
      warn("Chrome processes remain after the first kill; trying once more...");
      config.killChrome();
      waitForChromeExit(config, 4000);
    }
    const remain = config.listChromePids();
    if (remain.length > 0) {
      err(`${remain.length} Chrome process(es) still running; aborted.`);
      err("Debug profile was not deleted or changed, and no new Chrome was launched — state is unchanged.");
      process.exit(1);
    } else {
      ok("Chrome closed.");
    }
  }

  // 5.5) Hard gate: the port must truly be free before touching the profile dir or launching a new instance.
  //      The order is deliberate — the gate runs before deleting the profile. Proceeding while the old instance
  //      is alive hits the worst outcome: deleting a running Chrome's profile (destructive already), the new
  //      process fails to start because the port is occupied, and step 10's probeCDP is answered by the old
  //      endpoint, exiting 0 as "rebuild succeeded" — the caller thinks it has a new browser, while every
  //      later collection reads the old/another session. This must fail hard. Run it whether /json/version
  //      is healthy or not: HTTP 500 can still be holding the port.
  // Only worth a grace period if processes were killed; with no recognized Chrome, the holder will not exit on its own, so confirm quickly and fail.
  const graceMs = runningPids.length > 0 ? 8000 : 1000;
  if (!(await waitForPortFree(CDP_PORT, graceMs))) {
    const remain = config.listChromePids();
    err(
      existing
        ? `The old instance on CDP port ${CDP_PORT} is still answering; aborted.`
        : `CDP port ${CDP_PORT} is still occupied and was not freed; aborted.`
    );
    if (remain.length > 0) {
      err(`Reason: ${remain.length} Chrome process(es) did not exit (kill failed; possibly insufficient permissions or hung processes).`);
    } else if (runningPids.length === 0) {
      err("Reason: the port is held by an unrecognized process — no Chrome process was found, so the script cannot close it.");
    } else {
      err("Reason: Chrome processes exited, but another process still holds the port.");
    }
    const holder = describePortHolder(CDP_PORT);
    if (holder) err(`Holder: ${holder}`);
    err("Debug profile was not deleted or changed, and no new Chrome was launched — state is unchanged.");
    err(`Fix: stop the process using ${CDP_PORT} manually and rerun, or switch ports (node setup-cdp-chrome.js <other-port> ...).`);
    process.exit(1);
  }
  if (portWasListening) {
    ok(`CDP port ${CDP_PORT} is free.`);
  }

  // 6) --reset: wipe the debug profile
  if (ARGS.flags.reset) {
    log(`Deleting debug profile: ${debugProfile}`);
    rmDirSafe(debugProfile);
  }

  // 7) Copy / refresh the profile (Chrome is closed now, so SQLite is consistent; also sync top-level Local State for cookie decryption)
  const debugDefault = path.join(debugProfile, "Default");
  const srcLocalState = path.join(config.profileDir, "Local State");
  if (!fs.existsSync(debugDefault)) {
    log("Copying Chrome profile to the debug directory...");
    fs.mkdirSync(debugProfile, { recursive: true });
    try { fs.chmodSync(debugProfile, 0o700); } catch {}
    if (fs.existsSync(srcLocalState)) {
      copyFileSafe(srcLocalState, path.join(debugProfile, "Local State"));
    }
    copyDirRecursive(defaultProfile, debugDefault);
    ok(`Profile copied to: ${debugProfile}`);
  } else {
    log("Debug profile already exists; refreshing login-related files...");
    try { fs.chmodSync(debugProfile, 0o700); } catch {}
    if (fs.existsSync(srcLocalState)) {
      copyFileSafe(srcLocalState, path.join(debugProfile, "Local State"));
    }
    const n = refreshAuthFiles(defaultProfile, debugDefault);
    ok(`Refreshed ${n} login-related file(s)`);
  }

  // 8) Clear singleton locks
  clearSingletonLocks(debugProfile);

  // 9) Launch Chrome in CDP mode
  log(`Launching Chrome in CDP mode (port ${CDP_PORT})...`);
  const chromeArgs = [
    "--remote-debugging-address=127.0.0.1",
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${debugProfile}`,
    "--remote-allow-origins=*",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-features=ChromeWhatsNewUI",
  ];
  const child = spawn(chromePath, chromeArgs, { detached: true, stdio: "ignore" });
  const childPid = child.pid;
  let spawnError = null;
  child.on("error", (e) => { spawnError = e; });
  child.unref();

  /** Post-launch verification failed: clean up only the process this run spawned (the port responder is not ours; do not kill the user's other Chrome) */
  function abortAfterLaunch(reasons) {
    for (const line of reasons) err(line);
    err("Cleaning up the Chrome process just launched...");
    terminateLaunchTree(childPid);
    process.exit(1);
  }

  // 10) Wait for launch and verify. An answer alone is not success — it could be an old instance that was not
  //     closed, or another process that took the port. All four checks must pass:
  //     1. the new endpoint's browser GUID is obtainable (unobtainable = cannot compare; by contract neither same nor different);
  //     2. the GUID differs from before the rebuild (together with step 5.5 confirming the old endpoint disappeared);
  //     3. the spawned process is still alive (if dead, the responder is definitely not this launch);
  //     4. the port's LISTEN holder is inside this spawned process tree and carries this launch's
  //        --remote-debugging-port. The first three are indirect evidence — "old endpoint disappeared + identity
  //        changed + launcher alive" does not prove "the port belongs to it"; only step 4 binds port and process.
  log("Waiting for Chrome to start...");
  let identityMisses = 0;
  for (let i = 1; i <= 15; i++) {
    sleepSync(2000);
    if (spawnError) {
      abortAfterLaunch([`Failed to launch Chrome: ${spawnError.message}`]);
    }
    const version = await probeCDP(CDP_PORT);
    if (version) {
      const identity = cdpIdentity(version);
      if (identity === null) {
        // The endpoint may answer HTTP before identity is ready; allow two retries, then fail hard.
        if (++identityMisses < 3) {
          log(`   Port answered but instance identity is unavailable; retry ${identityMisses}/3...`);
          continue;
        }
        abortAfterLaunch([
          `CDP_IDENTITY_UNVERIFIABLE: port ${CDP_PORT} answered HTTP, but no instance identity (webSocketDebuggerUrl) could be read from /json/version.`,
          "Refusing to report success: without identity this cannot be proven to be a new instance — by contract it is neither same nor different, only unproven.",
          `Fix: confirm ${CDP_PORT} serves Chrome's CDP endpoint (not another HTTP service), or rerun on a different port.`,
        ]);
      }
      if (staleIdentity && identity === staleIdentity) {
        abortAfterLaunch([
          `Port ${CDP_PORT} is still answering from the pre-rebuild instance (${identity}), not the newly launched Chrome.`,
          "Refusing to report success: going further, every collection would read the old session.",
        ]);
      }
      if (!isChildAlive(child)) {
        const holder = describePortHolder(CDP_PORT);
        abortAfterLaunch([
          `Port ${CDP_PORT} has a CDP responder, but the Chrome just launched (pid ${childPid}) has exited.`,
          "Refusing to report success: this endpoint does not belong to this launch.",
          ...(holder ? [`Holder: ${holder}`] : []),
          `Fix: confirm ${CDP_PORT} is not taken by another process, or rerun on a different port.`,
        ]);
      }
      const owner = verifyPortOwnedByLaunch(CDP_PORT, childPid);
      if (!owner.ok) abortAfterLaunch(owner.lines);
      ok(`Chrome is running in CDP mode (port ${CDP_PORT})`);
      log(version.split("\n").slice(0, 5).join("\n"));
      process.exit(0);
    }
    log(`   Attempt ${i}/15...`);
  }

  // 11) Failure cleanup: kill the orphaned Chrome launched above
  err("Chrome CDP environment did not start within 30 seconds.");
  err("Cleaning up the Chrome process just launched...");
  terminateLaunchTree(childPid);
  err("Possible causes:");
  err("  - Chrome does not support --remote-debugging-port");
  err(`  - port ${CDP_PORT} is already used by another process`);
  err("  - the debug profile directory is corrupt (try --reset)");
  process.exit(1);
}

main().catch((e) => {
  err(`Launch failed: ${e.message}`);
  process.exit(1);
});
