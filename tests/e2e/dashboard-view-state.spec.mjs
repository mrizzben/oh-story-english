import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const fileA = "deconstructions/Ashfall/dashboard-view-a.md";
const fileB = "deconstructions/Ashfall/dashboard-view-b.md";
const original = "# View State\n\nThis is the manuscript on disk.\n";
const documentUrl = (file, mode = "edit") => `/?${new URLSearchParams({ file, mode })}`;

test.beforeEach(async ({ request }) => {
  const { workspace } = await (await request.get("/api/workspace")).json();
  await writeFile(resolve(workspace.path, fileA), original);
  await writeFile(resolve(workspace.path, fileB), "# Another document\n");
});

test.afterEach(async ({ request }) => {
  const { workspace } = await (await request.get("/api/workspace")).json();
  await Promise.all([fileA, fileB].map((file) => rm(resolve(workspace.path, file), { force: true })));
});

test("@mobile refresh and re-entry restore view, file, mode, and line-number preference, with explicit links taking priority", async ({ page }) => {
  await page.goto(documentUrl(fileA));
  await expect(page.locator("#editorInput")).toHaveValue(original);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await page.locator("#lineNumbersButton").click();
  // The file's collection and the current sidebar view can differ; both must be preserved on restore.
  if (await page.locator("#mobileBackButton").isVisible()) {
    await page.locator("#mobileBackButton").click();
  }
  await page.locator("#projectsTab").click();
  for (const navigate of [() => page.reload(), () => page.goto("/")]) {
    await navigate();
    await expect(page.locator("#previewPane")).toBeVisible();
    await expect(page.locator("#previewPane")).toContainText("This is the manuscript on disk");
    await expect(page.locator("#projectsTab")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#lineNumbersButton")).toHaveAttribute("aria-pressed", "false");
  }
  await page.goto(documentUrl(fileB));
  await expect(page.locator("#editorInput")).toBeVisible();
  await expect(page.locator("#editorTitle")).toHaveText("dashboard-view-b.md");
  await expect(page.locator("#librariesTab")).toHaveAttribute("aria-selected", "true");

  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#deleteButton").click();
  await expect(page.locator("#toastRegion")).toContainText("Deleted");
  await expect(page.locator("#editorWorkspace")).toBeHidden();
  await expect(page.locator("#fileTree")).toBeVisible();
  expect(new URL(page.url()).searchParams.has("file")).toBe(false);
  await page.reload();
  await expect(page.locator("#connectionStatus")).toBeHidden();
  await expect(page.locator("#editorWorkspace")).toBeHidden();
  await expect(page.locator("#toastRegion")).not.toContainText("File not found");
});

test("directory refresh and cancelled switching keep unsaved text, and saved view state stores only position", async ({ page, context }) => {
  await page.goto(documentUrl(fileA));
  await expect(page.locator("#editorInput")).toHaveValue(original);
  const draft = `${original}Unsaved changes`;
  await page.locator("#editorInput").fill(draft);
  await page.locator("#refreshButton").click();
  await expect(page.locator("#toastRegion")).toContainText("Workspace refreshed");
  await expect(page.locator("#editorInput")).toHaveValue(draft);
  await expect(page.locator("#dirtyStatus")).toContainText("Unsaved");
  let dismissed = false;
  page.once("dialog", async (dialog) => {
    dismissed = true;
    await dialog.dismiss();
  });
  await page.locator(`.file-row[data-path='${fileB}']`).click();
  expect(dismissed).toBe(true);
  await expect(page.locator("#editorInput")).toHaveValue(draft);
  expect(new URL(page.url()).searchParams.get("file")).toBe(fileA);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const stored = await page.evaluate(() => JSON.stringify(localStorage));
  expect(stored).not.toContain("Unsaved changes");
  const reopened = await context.newPage();
  await reopened.goto("/");
  await expect(reopened.locator("#previewPane")).toBeVisible();
  await expect(reopened.locator("#previewPane")).not.toContainText("Unsaved changes");
  await reopened.close();
});

test("workspace isolation, corrupted state, and stale files all recover to a usable page", async ({ page, request }) => {
  const data = await (await request.get("/api/workspace")).json();
  const key = `story_dashboard_view:${data.workspace.path}`;

  await page.goto(documentUrl(fileA));
  await expect(page.locator("#editorInput")).toHaveValue(original);
  await page.route("**/api/workspace", (route) => route.fulfill({
    json: { ...data, workspace: { ...data.workspace, path: `${data.workspace.path}/another-workspace` } },
  }));
  await page.goto("/");
  await expect(page.locator("#editorEmpty")).toBeVisible();
  await expect(page.locator("#connectionStatus")).toBeHidden();
  await page.unroute("**/api/workspace");

  await page.evaluate((key) => localStorage.setItem(key, "{broken"), key);
  await page.goto("/");
  await expect(page.locator("#editorEmpty")).toBeVisible();
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({
    file: "deconstructions/Ashfall/missing-file.md", view: "invalid", mode: "invalid",
  })), key);
  await page.goto("/");
  await expect(page.locator("#toastRegion")).toContainText("File not found");
  await expect(page.locator("#editorEmpty")).toBeVisible();
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).file, key)).toBeNull();
  expect(new URL(page.url()).searchParams.has("file")).toBe(false);
  await page.locator("#librariesTab").click();
  await page.locator(`.file-row[data-path='${fileA}']`).click();
  await expect(page.locator("#editorInput")).toHaveValue(original);
});

test("file links and line numbers still work when localStorage is disabled", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } });
  });
  await page.goto(documentUrl(fileA, "preview"));
  await expect(page.locator("#previewPane")).toContainText("View State");
  await page.locator("#lineNumbersButton").click();
  await page.reload();
  await expect(page.locator("#previewPane")).toBeVisible();
  expect(errors).toEqual([]);
});

test("light/dark defaults to the system scheme and remembers a manual toggle after reload", async ({ page }) => {
  const scheme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect.poll(scheme).toBe("dark");

  await page.locator("#themeButton").click();
  await expect.poll(scheme).toBe("light");
  await page.reload();
  await expect.poll(scheme).toBe("light");

  await page.locator("#themeButton").click();
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  await expect.poll(scheme).toBe("dark");
});

test("@mobile line numbers align with long English wrapping, blank lines, and scrolling; preview keeps source line numbers", async ({ page }, testInfo) => {
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(documentUrl(fileA));
  await expect(page.locator("#editorInput")).toHaveValue(original);
  const mixed = "Long wrapping line test_with_a_long_word_without_spaces 😀\t".repeat(12);
  const content = Array.from({ length: 40 }, (_, index) => index % 3 ? mixed : "").join("\n") + "\n";
  await page.locator("#editorInput").fill(content);
  await expect(page.locator(".gutter-line")).toHaveCount(41);
  const heightDifference = () => page.evaluate(() => {
    const input = document.querySelector("#editorInput");
    const gutter = document.querySelector("#lineNumbersGutter");
    return Math.abs(input.scrollHeight - gutter.scrollHeight);
  });
  await expect.poll(heightDifference).toBeLessThanOrEqual(2);
  await page.locator("#editorInput").press(process.platform === "darwin" ? "Meta+End" : "Control+End");
  // Explicit scrolling also covers browsers whose shortcut differs from the host OS.
  await page.locator("#editorInput").evaluate((input) => { input.scrollTop = input.scrollHeight; });
  await expect.poll(() => page.evaluate(() => Math.abs(
    document.querySelector("#editorInput").scrollTop - document.querySelector("#lineNumbersGutter").scrollTop,
  ))).toBeLessThanOrEqual(2);
  if (testInfo.project.name === "chromium") {
    await page.setViewportSize({ width: 900, height: 700 });
    await expect.poll(heightDifference).toBeLessThanOrEqual(2);
  }
  await page.locator("#lineNumbersButton").click();
  await expect(page.locator("#lineNumbersGutter")).toBeHidden();
  await page.locator("#lineNumbersButton").click();
  await expect.poll(heightDifference).toBeLessThanOrEqual(2);
  const markdown = "# Heading\n\nA paragraph.\n- Item\n> Quote\n```txt\nSample\n```\n\nEpilogue";
  await page.locator("#editorInput").fill(markdown);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  expect(await page.locator("#previewPane [data-line]").evaluateAll((nodes) => nodes.map((node) => node.dataset.line)))
    .toEqual(["1", "3", "4", "5", "6", "10"]);
  await expect(page.locator("#previewPane pre")).toHaveText("Sample");
  await page.screenshot({ path: testInfo.outputPath("preview-line-numbers.png") });
  expect(errors).toEqual([]);
});

test("@mobile switching long documents resets preview, edit, and caret to the start of the new file", async ({ page, request }) => {
  const { workspace } = await (await request.get("/api/workspace")).json();
  const body = "A prose paragraph.\n\n".repeat(150);
  await Promise.all([fileA, fileB].map((file) => writeFile(resolve(workspace.path, file), "# " + file + "\n\n" + body)));
  await page.goto(documentUrl(fileA));
  const input = page.locator("#editorInput");
  const preview = page.locator("#previewPane");
  await expect(input).toBeVisible();
  await input.evaluate((el) => {
    el.setSelectionRange(el.value.length, el.value.length);
    el.scrollTop = el.scrollHeight;
  });
  const editTop = await input.evaluate((el) => el.scrollTop);
  expect(editTop).toBeGreaterThan(0);
  await page.reload();
  await expect.poll(() => input.evaluate((el) => el.scrollTop)).toBe(editTop);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await preview.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  const previewTop = await preview.evaluate((el) => el.scrollTop);
  expect(previewTop).toBeGreaterThan(0);
  await page.reload();
  await expect.poll(() => preview.evaluate((el) => el.scrollTop)).toBe(previewTop);
  if (await page.locator("#mobileBackButton").isVisible()) await page.locator("#mobileBackButton").click();
  await page.locator(`.file-row[data-path='${fileB}']`).click();
  await expect(preview).toContainText(fileB);
  expect(await preview.evaluate((el) => el.scrollTop)).toBe(0);
  await page.locator('[data-mode="edit"]').click();
  await expect(input).toBeFocused();
  expect(await input.evaluate((el) => [el.scrollTop, el.selectionStart])).toEqual([0, 0]);
});

const CHAPTER_COUNT = 205;

async function createPagedChapterVolume(workspacePath, projectPath, directoryName) {
  const volume = resolve(workspacePath, projectPath, "manuscript", directoryName);
  await mkdir(volume, { recursive: true });
  await Promise.all(Array.from({ length: CHAPTER_COUNT }, (_, index) =>
    writeFile(resolve(volume, `chapter-${String(index + 1).padStart(3, "0")}.md`), "Placeholder")));
  return {
    volume,
    target: `${projectPath}/manuscript/${directoryName}/chapter-${String(CHAPTER_COUNT).padStart(3, "0")}.md`,
  };
}

test("@mobile refresh paginates the directory for the active file and scrolls to the selected row", async ({ page, request }) => {
  const { workspace, projects } = await (await request.get("/api/workspace")).json();
  const { volume, target } = await createPagedChapterVolume(workspace.path, projects[0].path, "pagination-volume");
  try {
    await page.goto(documentUrl(target));
    await expect(page.locator("#editorTitle")).toHaveText("chapter-205.md");
    await page.reload();
    if (await page.locator("#mobileBackButton").isVisible()) await page.locator("#mobileBackButton").click();
    await expect(page.locator(`.file-row[data-path='${target}'][data-active="true"]`)).toBeInViewport();
  } finally {
    await rm(volume, { recursive: true, force: true });
  }
});

test("after refreshing on the deconstructions tab, switching back to writing projects still reveals the active file", async ({ page, request }) => {
  const { workspace, projects } = await (await request.get("/api/workspace")).json();
  const { volume, target } = await createPagedChapterVolume(workspace.path, projects[0].path, "cross-tab-volume");
  try {
    await page.goto(documentUrl(target));
    await expect(page.locator("#editorTitle")).toHaveText("chapter-205.md");
    await page.getByRole("tab", { name: /Deconstructions/ }).click();
    await page.reload();
    await expect(page.locator("#editorTitle")).toHaveText("chapter-205.md");
    await page.getByRole("tab", { name: /Writing projects/ }).click();
    await expect(page.locator(`.file-row[data-path='${target}'][data-active="true"]`)).toBeInViewport();
  } finally {
    await rm(volume, { recursive: true, force: true });
  }
});
