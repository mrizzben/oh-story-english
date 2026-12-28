---
name: browser-cdp
description: "Use this skill when you need to control a Chrome browser via CDP (Chrome DevTools Protocol) to reuse existing login sessions. Covers: launching Chrome in debug mode, opening URLs, waiting for page load, evaluating JavaScript, taking snapshots, and extracting auth tokens. Trigger phrases: browser automation, CDP, agent-browser, browser control, Chrome CDP, reuse login session, extract token from browser."
metadata: {"openclaw":{"requires":{"bins":["agent-browser"]},"source":"https://github.com/zenstory-ai/oh-story"}}
---
# Browser CDP Control Tool

Connect to Chrome over CDP (Chrome DevTools Protocol) to reuse login sessions and perform browser actions.

## Prerequisites

- macOS / Linux / Windows (experimental); Google Chrome is installed and has been used at least once, so the source profile exists
- Node.js 20+
- `agent-browser` is installed: `npm install -g agent-browser`

> When launching or rebuilding requires terminating Chrome processes, get consent through the flow below first; unsaved tabs or drafts may be lost.

---

## Launch Flow (follow this order every time)

`{SKILL_DIR}` below means this skill's directory (browser-cdp).

**Step 1: probe the current state (no side effects)**

```bash
node {SKILL_DIR}/scripts/setup-cdp-chrome.js 9222 --detect-only
```

The output contains either `CDP_STATUS=ready` (with `CDP_URL` and `BROWSER`) or `CDP_STATUS=needs-setup` (with `CHROME_INSTALLED=no`, or `CHROME_RUNNING=yes/no` and `CHROME_PID_COUNT`).

**Step 2: branch on the probe result**

- `CDP_STATUS=needs-setup` and `CHROME_INSTALLED=no` -> Chrome was not found locally; tell the user to install Chrome and sign in to the needed sites once. Do not run setup.
- `CDP_STATUS=ready` and this task only needs a connection -> use `agent-browser --cdp 9222 ...` directly; **do not run setup**.
- Explicit `--reset` or `--profile` requested -> rebuild even when ready; follow "When Chrome must be stopped" below.
- `CDP_STATUS=needs-setup` and `CHROME_RUNNING=no` -> safe launch:
  ```bash
  node {SKILL_DIR}/scripts/setup-cdp-chrome.js 9222 --yes
  ```
- `CDP_STATUS=needs-setup` and `CHROME_RUNNING=yes` -> follow "When Chrome must be stopped" below.

**When Chrome must be stopped (consent flow)**: any command that would stop a running Chrome process (launching while Chrome runs, `--reset`, explicit `--profile`) follows these three steps:

1. Run once with the planned options plus `--dry-run` to see how many Chrome processes will be stopped;
2. Tell the user that N Chrome processes will be stopped and unsaved tabs or drafts may be lost, then ask whether to continue;
3. After the user agrees, rerun without `--dry-run` and with `--yes`; if the user declines, abandon this automation run.

In non-TTY calls, when Chrome is running and `--yes` was not passed, the script aborts with exit code 3 and prints `NEEDS_CONSENT: ...`. After getting consent, rerun; do not add `--yes` automatically.

**Changing the port**: when another program uses 9222, use a different port (e.g., 9333), then use the same port for every later `agent-browser --cdp` command and for any helper that takes a port (`--port 9333`, `cdp_port: 9333`).

---

## Launch Script Options

| Option | Description |
|--------|-------------|
| `--detect-only` | Probe only; modify nothing |
| `--yes` | Consent already given; skip interactive prompt |
| `--reset` | Wipe `~/chrome-debug-profile` before launching (use when login state expired) |
| `--profile <name>` | Source profile to use (default `Default`, e.g. `"Profile 1"`); passing it explicitly triggers a rebuild |
| `--dry-run` | Print the steps that would run without executing them |

Exit codes: `0` success / `1` general error / `2` bad arguments or user declined (TTY) / `3` consent required but `--yes` missing.

---

## Common Operations

```bash
# Open a page and wait for load
agent-browser --cdp 9222 open "<URL>"
agent-browser --cdp 9222 wait 3000

# Extract page text or an auth token (confirm the actual storage location per site)
agent-browser --cdp 9222 eval 'document.body.innerText.substring(0, 8000)'
agent-browser --cdp 9222 eval 'localStorage.getItem("token") || document.cookie'

# Interact with the page (snapshot provides interactive element references)
agent-browser --cdp 9222 snapshot -i
agent-browser --cdp 9222 click "<CSS or @e1>"
agent-browser --cdp 9222 type "<sel>" "<text>"

# Complex JS (quotes / $ / backticks: use base64 or --stdin to avoid escaping errors)
agent-browser --cdp 9222 eval -b "$(echo -n "document.querySelectorAll('a').length" | base64)"
cat <<'EOF' | agent-browser --cdp 9222 eval --stdin
const links = document.querySelectorAll('a');
links.length;
EOF
```

---

## Stop / Cleanup

- Closing the debug Chrome window is enough. If it is unresponsive, first verify the debug instance PID using `--user-data-dir` before stopping only that process; **never batch-kill processes by the Chrome executable name**:
  - macOS / Linux: `pgrep -af chrome-debug-profile` -> `kill -9 {PID}`
  - Windows (PowerShell): `Get-CimInstance Win32_Process | Where-Object CommandLine -like '*chrome-debug-profile*' | Select-Object ProcessId,CommandLine` -> `taskkill /F /PID {PID}`
- Login state expired: run `setup-cdp-chrome.js 9222 --reset` following the consent flow. If Chrome 127+ encrypted cookies were not carried over, sign in once directly in the debug window (omitting `--reset` keeps the profile persistent).

## Timeouts and Common Problems

Give slow page loads or batch collection a separate 30s timeout per page (macOS has no GNU `timeout` by default; use the existing Node cross-platform wrapper; Linux can also use `timeout 30`):

```bash
node -e 'const {spawnSync}=require("child_process");const r=spawnSync("agent-browser",["--cdp","9222","eval",process.argv[1]],{timeout:30000,stdio:"inherit"});if(r.error?.code==="ETIMEDOUT"){console.error("⏱ CDP operation timed out (30s)");process.exit(124);}process.exit(r.status??1);' "window.location.replace('https://example.com/')"
```

If it keeps hanging, the user can press `ESC` in the host to interrupt; after a failure, resume from the last checkpoint.

| Problem | Fix |
|---------|-----|
| `NEEDS_CONSENT` (exit code 3) / `--reset` / `--profile` | Use the consent flow: `--dry-run` first, then add `--yes` after consent |
| `CHROME_INSTALLED=no` or no source profile | Install Chrome and sign in once; with multiple profiles pass `--profile "Profile 1"` |
| Port not listening / launch timed out after 30s | Confirm with `--detect-only`; on a port conflict switch ports and update downstream callers; if the profile is corrupt, use `--reset` |
| Redirected to a login page / `eval` returns `null` | Operate the login with `snapshot -i`; verify the storage key and use `eval -b` or `--stdin` for complex JS |
