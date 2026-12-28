import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

test("browse deconstructions, search projects, and edit and save with the demo fixture", async ({ page, request }) => {
  const consoleErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  await page.goto("/");
  await expect(page).toHaveTitle(/OH STORY/);
  await expect(page.getByText("OH STORY", { exact: true })).toBeVisible();
  // The online state hides the persistent green dot pill; it appears only when disconnected.
  await expect(page.locator("#connectionStatus")).toBeHidden();
  await expect(page.locator("#librariesBadge")).toHaveText("2");
  await expect(page.locator("#projectsBadge")).toHaveText("1");
  // With both libraries and projects present, Writing projects is the default tab.
  await expect(page.locator("#projectsTab")).toHaveAttribute("aria-selected", "true");

  await page.locator("#projectsTab").focus();
  await page.locator("#projectsTab").press("ArrowLeft");
  await expect(page.locator("#librariesTab")).toHaveAttribute("aria-selected", "true");
  await page.locator("#librariesTab").press("ArrowRight");
  await expect(page.locator("#projectsTab")).toHaveAttribute("aria-selected", "true");
  await page.locator("#librariesTab").click();
  await expect(page.locator("#librariesTab")).toHaveAttribute("aria-selected", "true");

  await expect(page.locator("#fileTree")).toContainText("Ashfall");
  await expect(page.locator("#fileTree")).toContainText("Quiet Harbor");
  await page.locator(".file-row[data-path='deconstructions/Ashfall/breakdown-report.md']").click();
  await expect(page.locator("#editorTitle")).toHaveText("breakdown-report.md");
  await expect(page.locator("#editorInput")).toHaveValue(/Ashfall/);

  const marker = `\n\n<!-- dashboard-e2e-${Date.now()} -->`;
  await page.locator("#editorInput").fill(
    `${await page.locator("#editorInput").inputValue()}${marker}`,
  );
  await expect(page.locator("#dirtyStatus")).toContainText("Unsaved");
  await expect(page.locator("#saveButton")).toBeEnabled();

  const shortcut = process.platform === "darwin" ? "Meta+s" : "Control+s";
  await page.locator("#editorInput").press(shortcut);
  await expect(page.locator("#dirtyStatus")).toContainText("Saved");
  await expect(page.locator("#toastRegion")).toContainText("Saved breakdown-report.md");

  const activePath = await page.locator(".file-row[data-active='true']").getAttribute("data-path");
  const persisted = await request.get(`/api/file?path=${encodeURIComponent(activePath)}`);
  expect(persisted.ok()).toBeTruthy();
  expect((await persisted.json()).content).toContain(marker.trim());

  await page.locator("#editorInput").fill("<img src=x onerror=alert('unsafe')>\n\n# Safe Preview");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.locator("#previewPane")).toContainText("<img src=x onerror=alert('unsafe')>");
  await expect(page.locator("#previewPane img")).toHaveCount(0);
  await expect(page.locator("#previewPane h1")).toHaveText("Safe Preview");

  await page.getByRole("tab", { name: /Writing projects/ }).click();
  await expect(page.locator("#treeTruncationNotice")).toHaveCount(0);
  await expect(page.locator("#fileTree")).not.toContainText("relationships.md");
  await page.locator("summary").filter({ hasText: "settings" }).click();
  await expect(page.locator("#fileTree")).toContainText("relationships.md");
  const unfilteredRows = await page.locator("#fileTree .file-row").count();
  expect(unfilteredRows).toBeGreaterThan(1);

  // Search scans on demand on the server, so Lena is found even inside an unexpanded characters folder.
  await page.locator("#treeSearch").fill("Lena");
  await expect(page.locator("#fileTree")).toContainText("Lena.md");
  await expect(page.locator("#fileTree")).not.toContainText("relationships.md");
  await expect(page.locator("#fileTree")).not.toContainText("chapter-003");
  await expect(page.locator("#fileTree")).not.toContainText("Ashfall");
  // Assert that the tree is filtered to the hit set rather than comparing row counts: hit counts vary
  // as the demo adds files with the same name (characters appear in both settings and tracking).
  const filteredPaths = await page
    .locator("#fileTree .file-row")
    .evaluateAll((rows) => rows.map((row) => row.dataset.path ?? ""));
  expect(filteredPaths.length).toBeGreaterThan(0);
  expect(filteredPaths.every((path) => path.includes("Lena"))).toBe(true);
  await page.locator("#refreshButton").click();
  await expect(page.locator("#toastRegion")).toContainText("Workspace refreshed");
  await expect(page.locator("#fileTree")).toContainText("Lena.md");

  // Clearing search returns to the loaded tree without collapsing the settings folder the author opened.
  await page.locator("#treeSearch").press("Escape");
  await expect(page.locator("#treeSearch")).toHaveValue("");
  await expect(page.locator("#fileTree")).toContainText("relationships.md");
  expect(await page.locator("#fileTree .file-row").count()).toBe(unfilteredRows);

  expect(consoleErrors).toEqual([]);
});

test("deleting a file from the real demo asks for explicit confirmation and refreshes the tree", async ({ page, request }, testInfo) => {
  const retryFiles = [
    "deconstructions/Ashfall/_progress.md",
    "deconstructions/Ashfall/quick-preview.md",
    "deconstructions/Ashfall/summary.md",
  ];
  const filePath = retryFiles[testInfo.retry];
  await page.goto("/?view=libraries");
  const targetRow = page.locator(`.file-row[data-path='${filePath}']`);
  await expect(targetRow).toBeVisible();

  const fileName = filePath.split("/").at(-1);
  await targetRow.click();
  await expect(page.locator("#editorTitle")).toHaveText(fileName);

  // Assertions inside the dialog callback do not run when no dialog appears; record outside then assert
  // after clicking, and test the cancel path first.
  let dismissed = null;
  page.once("dialog", async (dialog) => {
    dismissed = { type: dialog.type(), message: dialog.message() };
    await dialog.dismiss();
  });
  await page.locator("#deleteButton").click();
  await expect.poll(() => dismissed).not.toBeNull();
  expect(dismissed.type).toBe("confirm");
  expect(dismissed.message).toContain(fileName);
  expect(dismissed.message).toContain("cannot be undone");

  await expect(page.locator(`.file-row[data-path='${filePath}']`)).toHaveCount(1);
  await expect(page.locator("#editorTitle")).toHaveText(fileName);
  const survived = await request.get(`/api/file?path=${encodeURIComponent(filePath)}`);
  expect(survived.status()).toBe(200);

  let accepted = null;
  page.once("dialog", async (dialog) => {
    accepted = { type: dialog.type(), message: dialog.message() };
    await dialog.accept();
  });
  await page.locator("#deleteButton").click();
  await expect.poll(() => accepted).not.toBeNull();
  expect(accepted.type).toBe("confirm");
  expect(accepted.message).toContain(fileName);
  expect(accepted.message).toContain("cannot be undone");

  await expect(page.locator("#toastRegion")).toContainText("Deleted");
  await expect(page.locator("#editorEmpty")).toBeVisible();
  await expect(page.locator(`.file-row[data-path='${filePath}']`)).toHaveCount(0);

  const deleted = await request.get(`/api/file?path=${encodeURIComponent(filePath)}`);
  expect(deleted.status()).toBe(404);
});

test("switching files during a save never writes the result onto the newly opened file", async ({ page, request }) => {
  const fileA = "deconstructions/Ashfall/style.md";
  const fileB = "deconstructions/Ashfall/breakdown-report.md";
  await page.goto("/?view=libraries");
  await expect(page.locator(`.file-row[data-path='${fileA}']`)).toBeVisible();

  // Slow down PUT to simulate slow saves from network drives or antivirus scans.
  await page.route("**/api/file", async (route) => {
    if (route.request().method() === "PUT") {
      await new Promise((accept) => setTimeout(accept, 1500));
    }
    await route.continue();
  });

  await page.locator(`.file-row[data-path='${fileA}']`).click();
  await expect(page.locator("#editorTitle")).toHaveText("style.md");
  const markerA = `\n<!-- dashboard-race-a-${Date.now()} -->`;
  await page.locator("#editorInput").fill(
    `${await page.locator("#editorInput").inputValue()}${markerA}`,
  );
  await page.locator("#saveButton").click();
  await expect(page.locator("#dirtyStatus")).toContainText("Saving");

  // While the save is in flight, switch to another file and keep writing.
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator(`.file-row[data-path='${fileB}']`).click();
  await expect(page.locator("#editorTitle")).toHaveText("breakdown-report.md");
  const markerB = `\n<!-- dashboard-race-b-${Date.now()} -->`;
  await page.locator("#editorInput").fill(
    `${await page.locator("#editorInput").inputValue()}${markerB}`,
  );
  await expect(page.locator("#dirtyStatus")).toContainText("Unsaved");

  // When A's save lands it may only report A; B stays unsaved and is not marked saved.
  await expect(page.locator("#toastRegion")).toContainText("Saved style.md");
  await expect(page.locator("#dirtyStatus")).toContainText("Unsaved");
  await expect(page.locator("#saveButton")).toBeEnabled();

  const persistedA = await request.get(`/api/file?path=${encodeURIComponent(fileA)}`);
  expect((await persistedA.json()).content).toContain(markerA.trim());
  const staleB = await request.get(`/api/file?path=${encodeURIComponent(fileB)}`);
  expect((await staleB.json()).content).not.toContain(markerB.trim());

  // Saving B must use B's own version, not a false conflict caused by A's version.
  await page.locator("#saveButton").click();
  await expect(page.locator("#toastRegion")).toContainText("Saved breakdown-report.md");
  await expect(page.locator("#dirtyStatus")).toContainText("Saved");
  await expect(page.locator("#conflictDialog")).toBeHidden();
  const savedB = await request.get(`/api/file?path=${encodeURIComponent(fileB)}`);
  expect((await savedB.json()).content).toContain(markerB.trim());
});

test("words typed while a save is in flight remain unsaved", async ({ page, request }) => {
  const filePath = "deconstructions/Ashfall/style.md";
  await page.goto("/?view=libraries");
  await expect(page.locator(`.file-row[data-path='${filePath}']`)).toBeVisible();
  await page.route("**/api/file", async (route) => {
    if (route.request().method() === "PUT") {
      await new Promise((accept) => setTimeout(accept, 1500));
    }
    await route.continue();
  });

  await page.locator(`.file-row[data-path='${filePath}']`).click();
  await expect(page.locator("#editorTitle")).toHaveText("style.md");
  const saveMarker = `\n<!-- dashboard-inflight-saved-${Date.now()} -->`;
  await page.locator("#editorInput").fill(
    `${await page.locator("#editorInput").inputValue()}${saveMarker}`,
  );

  const shortcut = process.platform === "darwin" ? "Meta+s" : "Control+s";
  await page.locator("#editorInput").press(shortcut);
  await expect(page.locator("#dirtyStatus")).toContainText("Saving");
  const lateMarker = "\n<!-- dashboard-inflight-late -->";
  await page.locator("#editorInput").fill(
    `${await page.locator("#editorInput").inputValue()}${lateMarker}`,
  );

  await expect(page.locator("#toastRegion")).toContainText("Saved style.md");
  await expect(page.locator("#dirtyStatus")).toContainText("Unsaved");
  await expect(page.locator("#saveButton")).toBeEnabled();

  const persisted = await request.get(`/api/file?path=${encodeURIComponent(filePath)}`);
  const content = (await persisted.json()).content;
  expect(content).toContain(saveMarker.trim());
  expect(content).not.toContain(lateMarker.trim());
});

test("a CRLF manuscript is not rewritten wholesale by one edit, and the dirty flag clears cleanly", async ({ page, request }) => {
  const filePath = "novels/Hype Cut/settings/style.md";
  const loaded = await request
    .get(`/api/file?path=${encodeURIComponent(filePath)}`)
    .then((response) => response.json());
  const crlfContent = loaded.content.replaceAll("\r\n", "\n").replaceAll("\n", "\r\n");
  const converted = await request.put("/api/file", {
    data: { path: filePath, content: crlfContent, expectedVersion: loaded.version },
  });
  expect(converted.ok()).toBeTruthy();
  expect(crlfContent).toContain("\r\n");

  await page.goto("/");
  await page.getByRole("tab", { name: /Writing projects/ }).click();
  await page.locator("#treeSearch").fill("style");
  await page.locator(`.file-row[data-path='${filePath}']`).click();
  await expect(page.locator("#editorTitle")).toHaveText("style.md");
  await expect(page.locator("#dirtyStatus")).toContainText("Saved");

  // Typing one character then deleting it must return to Saved; if the baseline kept CRLF it would stay dirty forever.
  await page.locator("#editorInput").press("End");
  await page.locator("#editorInput").pressSequentially("x");
  await expect(page.locator("#dirtyStatus")).toContainText("Unsaved");
  await page.locator("#editorInput").press("Backspace");
  await expect(page.locator("#dirtyStatus")).toContainText("Saved");

  await page.locator("#editorInput").pressSequentially("x");
  await page.locator("#saveButton").click();
  await expect(page.locator("#dirtyStatus")).toContainText("Saved");

  const saved = await request
    .get(`/api/file?path=${encodeURIComponent(filePath)}`)
    .then((response) => response.json());
  expect(saved.content).toContain("\r\n");
  expect(saved.content.replaceAll("\r\n", "")).not.toContain("\n");
  expect(saved.size).toBe(Buffer.byteLength(crlfContent) + Buffer.byteLength("x"));
});

test("a stray CR in an LF manuscript does not save the whole file as CR-only", async ({ page, request }) => {
  const filePath = "novels/Hype Cut/settings/style.md";
  const loaded = await request
    .get(`/api/file?path=${encodeURIComponent(filePath)}`)
    .then((response) => response.json());
  const mixedContent = "# Style\nFirst line.\nSecond before\rSecond after.\nThird line.\n";
  const converted = await request.put("/api/file", {
    data: { path: filePath, content: mixedContent, expectedVersion: loaded.version },
  });
  expect(converted.ok()).toBeTruthy();

  await page.goto("/");
  await page.getByRole("tab", { name: /Writing projects/ }).click();
  await page.locator("#treeSearch").fill("style");
  await page.locator(`.file-row[data-path='${filePath}']`).click();
  await expect(page.locator("#editorTitle")).toHaveText("style.md");

  await page.locator("#editorInput").press("End");
  await page.locator("#editorInput").pressSequentially("x");
  await page.locator("#saveButton").click();
  await expect(page.locator("#dirtyStatus")).toContainText("Saved");

  const saved = await request
    .get(`/api/file?path=${encodeURIComponent(filePath)}`)
    .then((response) => response.json());
  expect(saved.content).toContain("\n");
  expect(saved.content).not.toContain("\r");
  expect(saved.content.split("\n")).toHaveLength(6);
});

test("a stray CR in a CRLF manuscript does not trigger a whole-file LF rewrite in reverse", async ({ page, request }) => {
  const filePath = "novels/Hype Cut/settings/style.md";
  const loaded = await request
    .get(`/api/file?path=${encodeURIComponent(filePath)}`)
    .then((response) => response.json());
  const converted = await request.put("/api/file", {
    data: {
      path: filePath,
      content: "# Style\r\nFirst line.\r\nSecond before\rSecond after.\r\nThird line.",
      expectedVersion: loaded.version,
    },
  });
  expect(converted.ok()).toBeTruthy();

  await page.goto("/");
  await page.getByRole("tab", { name: /Writing projects/ }).click();
  await page.locator("#treeSearch").fill("style");
  await page.locator(`.file-row[data-path='${filePath}']`).click();
  const editor = page.locator("#editorInput");
  await expect(page.locator("#editorTitle")).toHaveText("style.md");
  await expect(editor).toBeEnabled();
  await editor.press("End");
  await editor.pressSequentially("\nx");
  await page.locator("#saveButton").click();
  await expect(page.locator("#dirtyStatus")).toContainText("Saved");

  const saved = await request
    .get(`/api/file?path=${encodeURIComponent(filePath)}`)
    .then((response) => response.json());
  expect(saved.content).toContain("\r\n");
  expect(saved.content.replaceAll("\r\n", "")).not.toContain("\r");
  expect(saved.content.split("\r\n")).toHaveLength(6);
});

test("opening a manuscript does not collapse the folder the author is browsing", async ({ page }) => {
  const rowPath = "novels/Hype Cut/outline/chapter-002.md";
  await page.goto("/");
  await page.getByRole("tab", { name: /Writing projects/ }).click();
  await expect(page.locator("#fileTree")).toContainText("Hype Cut");

  await page.locator("summary").filter({ hasText: "outline" }).click();
  const row = page.locator(`.file-row[data-path='${rowPath}']`);
  await expect(row).toBeVisible();

  await row.click();
  await expect(page.locator("#editorTitle")).toHaveText("chapter-002.md");
  await expect(row).toBeVisible();
  await expect(row).toHaveAttribute("data-active", "true");

  await page.locator("#refreshButton").click();
  await expect(page.locator("#toastRegion")).toContainText("Workspace refreshed");
  await expect(row).toBeVisible();
  await expect(row).toHaveAttribute("data-active", "true");

  await page.locator("#treeSearch").fill("chapter-002");
  await expect(page.locator("#fileTree")).not.toContainText("chapter-003");
  await page.locator("#treeSearch").fill("");
  await expect(row).toBeVisible();
});

test("deep folders are no longer cut off by the initial scan depth and can still be found on demand via search", async ({ page, request }) => {
  const workspace = await request.get("/api/workspace").then((response) => response.json());
  const projectPath = workspace.projects[0].path;
  const nestedRoot = resolve(workspace.workspace.path, projectPath, "manuscript", "Deep Volume");
  const nestedLeaf = resolve(
    nestedRoot,
    ...Array.from({ length: 11 }, (_, index) => `Level ${index + 1}`),
  );

  try {
    await mkdir(nestedLeaf, { recursive: true });
    await writeFile(resolve(nestedLeaf, "buried-chapter.md"), "Deep manuscript text", "utf8");

    await page.goto("/");
    await page.getByRole("tab", { name: /Writing projects/ }).click();
    await page.locator("#treeSearch").fill("buried-chapter");
    await expect(page.locator("#fileTree")).toContainText("buried-chapter.md");
    await expect(page.locator("#treeTruncationNotice")).toHaveCount(0);
  } finally {
    await rm(nestedRoot, { recursive: true, force: true });
  }
});

test("directory read failures show permission or mount hints instead of pretending the library is empty", async ({ page }) => {
  await page.route("**/api/workspace", async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    payload.libraries = [];
    payload.scanErrors = [
      { path: "deconstructions", code: "EACCES", message: "Directory could not be read" },
    ];
    payload.limits = {
      ...payload.limits,
      truncated: true,
      truncatedByReadError: true,
    };
    await route.fulfill({ response, json: payload });
  });

  await page.goto("/");
  await expect(page.locator("#treeTruncationNotice")).toContainText("deconstructions could not be read");
  await expect(page.locator("#treeTruncationNotice")).toContainText("Check permissions and drive mount status for these folders");
});

test("after a top-level directory auto-load fails, stop refetching and retry only when the user clicks", async ({ page }) => {
  let treeRequests = 0;
  await page.route("**/api/workspace", async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    payload.libraries = [
      {
        name: "Broken Archive",
        path: "deconstructions/Broken Archive",
        type: "directory",
        children: [],
        loaded: false,
      },
    ];
    payload.projects = [];
    payload.stats.libraries = 1;
    payload.stats.projects = 0;
    await route.fulfill({ response, json: payload });
  });
  await page.route("**/api/tree?*", async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("path") !== "deconstructions/Broken Archive") {
      await route.continue();
      return;
    }
    treeRequests += 1;
    await route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({
        error: {
          code: "directory_unreadable",
          message: "Directory could not be read. Check permissions or mount status: deconstructions/Broken Archive",
        },
      }),
    });
  });

  await page.goto("/");
  const retry = page.getByRole("button", { name: "Failed to load directory. Click to retry" });
  await expect(retry).toBeVisible();
  await page.waitForTimeout(500);
  expect(treeRequests).toBe(1);
  await expect(page.locator("#toastRegion .toast")).toHaveCount(1);

  await retry.click();
  await expect.poll(() => treeRequests).toBe(2);
  await page.waitForTimeout(300);
  expect(treeRequests).toBe(2);
  await expect(retry).toBeVisible();
});

test("search with zero hits still shows specific truncation warnings by reason", async ({ page }) => {
  await page.route("**/api/search?*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        query: "missing-file",
        scope: "projects",
        results: [],
        truncated: true,
        truncation: {
          byResults: false,
          byNodes: true,
          byDepth: false,
          byReadError: false,
        },
        scanErrors: [],
        limits: {
          maxResults: 100,
          maxNodes: 5000,
          maxDepth: 20,
        },
      }),
    });
  });

  await page.goto("/");
  await page.getByRole("tab", { name: /Writing projects/ }).click();
  await page.locator("#treeSearch").fill("missing-file");
  await expect(page.locator("#fileTree")).toContainText(
    "Search did not finish, so whether “missing-file” exists is still unknown",
  );
  await expect(page.locator("#fileTree")).toContainText(
    "Search reached the 5,000-node scan limit. Later folders were not checked",
  );
});

test("search with zero hits and a directory read failure shows permission or mount hints", async ({ page }) => {
  await page.route("**/api/search?*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        query: "target-chapter",
        scope: "projects",
        results: [],
        truncated: true,
        truncation: {
          byResults: false,
          byNodes: false,
          byDepth: false,
          byReadError: true,
        },
        scanErrors: [{ path: "Example Book/manuscript/Restricted Volume", code: "EACCES" }],
        limits: {
          maxResults: 100,
          maxNodes: 5000,
          maxDepth: 20,
        },
      }),
    });
  });

  await page.goto("/");
  await page.getByRole("tab", { name: /Writing projects/ }).click();
  await page.locator("#treeSearch").fill("target-chapter");
  await expect(page.locator("#fileTree")).toContainText(
    "Search did not finish, so whether “target-chapter” exists is still unknown",
  );
  await expect(page.locator("#fileTree")).toContainText("Example Book/manuscript/Restricted Volume could not be read");
  await expect(page.locator("#fileTree")).toContainText("Check folder permissions and drive mount status");
  await expect(page.locator("#fileTree")).not.toContainText("No matches for “target-chapter”");
});

test("wide directories load by page; clicking Load more appends without losing the first batch", async ({ page, request }) => {
  const workspace = await request.get("/api/workspace").then((response) => response.json());
  const project = resolve(workspace.workspace.path, workspace.projects[0].path);
  const volume = resolve(project, "manuscript", "Batch Volume");

  try {
    await mkdir(volume, { recursive: true });
    for (let start = 0; start < 205; start += 100) {
      await Promise.all(
        Array.from({ length: Math.min(100, 205 - start) }, (_, offset) =>
          writeFile(
            resolve(volume, `chapter-${String(start + offset + 1).padStart(3, "0")}.md`),
            "Placeholder",
            "utf8",
          ),
        ),
      );
    }

    await page.goto("/");
    await page.getByRole("tab", { name: /Writing projects/ }).click();
    await page.locator("summary").filter({ hasText: "manuscript" }).click();
    await page.locator("summary").filter({ hasText: "Batch Volume" }).click();
    const first = page.locator(
      `.file-row[data-path='${workspace.projects[0].path}/manuscript/Batch Volume/chapter-001.md']`,
    );
    const last = page.locator(
      `.file-row[data-path='${workspace.projects[0].path}/manuscript/Batch Volume/chapter-205.md']`,
    );
    await expect(first).toBeVisible();
    await expect(last).toHaveCount(0);
    await page.getByRole("button", { name: "Load more" }).click();
    await expect(first).toBeVisible();
    await expect(last).toBeVisible();
    await expect(page.getByRole("button", { name: "Load more" })).toHaveCount(0);
  } finally {
    await rm(volume, { recursive: true, force: true });
  }
});

test("@mobile the mobile viewport can still open the outline of a real long project", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("OH STORY", { exact: true })).toBeVisible();
  await expect(page.locator(".archive-panel")).toBeVisible();

  await page.getByRole("tab", { name: /Writing projects/ }).click();
  await expect(page.locator("#fileTree")).toContainText("Hype Cut");
  await page.locator("summary").filter({ hasText: "outline" }).click();
  await page
    .locator(".file-row[data-path='novels/Hype Cut/outline/outline.md']")
    .click();

  await expect(page.locator("#editorTitle")).toHaveText("outline.md");
  await expect(page.locator("#editorWorkspace")).toBeVisible();
  await expect(page.locator("#saveButton")).toBeVisible();
  await expect(page.locator("#editorInput")).toBeVisible();

  if (page.viewportSize().width <= 720) {
    await expect(page.locator(".archive-panel")).toBeHidden();
    await page.locator("#mobileBackButton").click();
    await expect(page.locator(".archive-panel")).toBeVisible();
    await expect(page.locator(".editor-panel")).toBeHidden();
  }
});
