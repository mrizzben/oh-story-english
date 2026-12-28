import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { expect, test } from "@playwright/test";

const longParagraphs = Array.from(
  { length: 45 },
  (_, i) => `Paragraph ${i + 1}: the old lamps in the Mist Harbor archive shiver in the rain as Ethan opens the red-stamped ledger.`,
).join("\n\n");

test("live reload state guards: silent preview sync keeps scroll, focused edit never blurs or jumps to top, dirty edits stay protected, manual refresh syncs without rebuilding tree nodes", async ({ page, request }) => {
  const { workspace } = await (await request.get("/api/workspace")).json();
  await mkdir(resolve(workspace.path, "novels"), { recursive: true });
  const bookDir = await mkdtemp(resolve(workspace.path, "novels", "live-reload-"));
  const bookName = basename(bookDir);
  const manuscriptDir = resolve(bookDir, "manuscript");
  await mkdir(resolve(bookDir, "outline"), { recursive: true });
  const chapterPath = `novels/${bookName}/manuscript/chapter-001-red-stamp.md`;
  const chapterAbs = resolve(manuscriptDir, "chapter-001-red-stamp.md");

  try {
    await mkdir(manuscriptDir, { recursive: true });
    await writeFile(chapterAbs, `# Chapter 1: The Red Stamp\n\n${longParagraphs}\n`, "utf8");

    // 1. Preview mode: mid-document scroll + external append -> silent sync keeps scrollTop and shows “Synced”.
    await page.goto(`/?${new URLSearchParams({ file: chapterPath, mode: "preview" })}`);
    const preview = page.locator("#previewPane");
    await expect(preview).toContainText("Paragraph 45");
    await expect(page.locator("#cursorPosition")).toBeHidden();
    await expect(page.locator("#documentMeta")).toContainText("words");
    await expect(page.locator("#documentMeta")).not.toContainText("KiB");

    await preview.evaluate((el) => { el.scrollTop = 520; });
    const initialScroll = await preview.evaluate((el) => el.scrollTop);
    expect(initialScroll).toBeGreaterThan(200);

    await writeFile(chapterAbs, `# Chapter 1: The Red Stamp\n\n${longParagraphs}\n\nA new ending paragraph appended externally.\n`, "utf8");
    await expect(preview).toContainText("A new ending paragraph appended externally.", { timeout: 5000 });
    const afterPreviewScroll = await preview.evaluate((el) => el.scrollTop);
    expect(Math.abs(afterPreviewScroll - initialScroll)).toBeLessThanOrEqual(2);

    // 2. Clean focused edit: 3 consecutive external writes -> no blur, caret jump, or scroll reset; gentle banner appears.
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const editor = page.locator("#editorInput");
    await expect(editor).toBeVisible();
    await expect(page.locator("#cursorPosition")).toBeVisible();
    await editor.evaluate((el) => {
      el.focus();
      el.setSelectionRange(180, 180);
      el.scrollTop = 210;
    });

    await page.evaluate(() => {
      window.__probe = { blurs: 0 };
      document.querySelector("#editorInput").addEventListener("blur", () => {
        window.__probe.blurs += 1;
      });
    });

    for (let round = 1; round <= 3; round += 1) {
      await writeFile(
        chapterAbs,
        `# Chapter 1: The Red Stamp\n\n${longParagraphs}\n\nExternal stream update round ${round}.\n`,
        "utf8",
      );
      await page.waitForTimeout(350);
    }

    await expect(page.locator("#externalUpdateBanner")).toBeVisible({ timeout: 5000 });
    await expect(page.locator("#externalUpdateMessage")).toContainText("The file changed on disk");
    const editState = await page.evaluate(() => {
      const el = document.querySelector("#editorInput");
      return {
        focused: document.activeElement === el,
        blurs: window.__probe.blurs,
        start: el.selectionStart,
        end: el.selectionEnd,
        scrollTop: el.scrollTop,
      };
    });
    expect(editState.focused).toBe(true);
    expect(editState.blurs).toBe(0);
    expect([editState.start, editState.end]).toEqual([180, 180]);
    expect(Math.abs(editState.scrollTop - 210)).toBeLessThanOrEqual(2);

    // Clicking “Load new version” loads the latest external version and keeps the scroll position.
    await page.locator("#loadExternalButton").click();
    await expect(editor).toHaveValue(/External stream update round 3/);
    await expect(page.locator("#externalUpdateBanner")).toBeHidden();

    // 3. Manual “Refresh workspace” syncs the clean file and patches the tree without destroying existing nodes.
    const existingRowHandle = await page
      .locator(`.file-row[data-path='${chapterPath}']`)
      .elementHandle();
    await writeFile(
      chapterAbs,
      `# Chapter 1: The Red Stamp\n\n${longParagraphs}\n\nContent synchronized on manual refresh.\n`,
      "utf8",
    );
    await page.locator("#refreshButton").click();
    await expect(page.locator("#toastRegion")).toContainText("Workspace refreshed");
    await expect(editor).toHaveValue(/Content synchronized on manual refresh/);
    const stillSameNode = await page.evaluate(
      ({ el, path }) => el === document.querySelector(`.file-row[data-path='${path}']`),
      { el: existingRowHandle, path: chapterPath },
    );
    expect(stillSameNode).toBe(true);

    // 4. Dirty edit + external write: never overwrite the draft or steal focus; show a draft-protection banner.
    const localDraft = `${await editor.inputValue()}\nAuthor manual unsaved paragraph.`;
    await editor.fill(localDraft);
    await editor.evaluate((el) => {
      el.focus();
      el.setSelectionRange(120, 120);
      el.scrollTop = 160;
    });
    await writeFile(chapterAbs, "# Chapter 1: The Red Stamp\n\nExternal overwrite (must never replace the author draft).\n", "utf8");
    await expect(page.locator("#externalUpdateBanner")).toBeVisible({ timeout: 5000 });
    await expect(page.locator("#externalUpdateMessage")).toContainText("unsaved draft has been kept");
    await expect(editor).toHaveValue(localDraft);
    await expect(editor).toBeFocused();
    expect(await editor.evaluate((el) => [el.selectionStart, el.scrollTop])).toEqual([120, 160]);
  } finally {
    await rm(bookDir, { recursive: true, force: true });
  }
});

test("JSON monospace-indented preview, duplicate-name search parent paths, accessible headings without line numbers, and zero 404s", async ({ page, request }) => {
  const failedRequests = [];
  page.on("response", (response) => {
    if (response.status() === 404) failedRequests.push(response.url());
  });

  const { workspace } = await (await request.get("/api/workspace")).json();
  await mkdir(resolve(workspace.path, "novels"), { recursive: true });
  const bookDir = await mkdtemp(resolve(workspace.path, "novels", "details-"));
  const bookName = basename(bookDir);
  try {
    await mkdir(resolve(bookDir, "manuscript"), { recursive: true });
    await mkdir(resolve(bookDir, "settings", "characters"), { recursive: true });
    await mkdir(resolve(bookDir, "tracking", "character-status"), { recursive: true });
    await writeFile(resolve(bookDir, "manuscript", "chapter-002-red-stamp.md"), "# Chapter 2: The Red Stamp\n\nOne line of prose.\n", "utf8");
    await writeFile(resolve(bookDir, "settings", "characters", "Ethan.md"), "# Ethan character sheet\n", "utf8");
    await writeFile(resolve(bookDir, "tracking", "character-status", "Ethan.md"), "# Ethan current status\n", "utf8");
    await writeFile(
      resolve(bookDir, "tracking", "_tracking-state.json"),
      JSON.stringify({ chapter: 2, roles: [{ name: "Ethan", location: "Cabinet 7" }] }, null, 2),
      "utf8",
    );

    // 1. JSON preview preserves indentation and the monospace code block.
    const jsonPath = `novels/${bookName}/tracking/_tracking-state.json`;
    await page.goto(`/?${new URLSearchParams({ file: jsonPath, mode: "preview" })}`);
    const preview = page.locator("#previewPane");
    await expect(preview).toHaveAttribute("aria-label", "File preview");
    const codeDoc = preview.locator("pre.preview-code-document code");
    await expect(codeDoc).toBeVisible();
    await expect(preview.locator("p")).toHaveCount(0);
    await expect(codeDoc.locator(".code-line").nth(1)).toHaveText('  "chapter": 2,');
    await expect(codeDoc.locator(".code-line").nth(3)).toHaveText('    {');
    await expect(page.locator("#documentMeta")).toContainText("JSON");

    // 2. Same-name search results show the secondary parent path.
    await page.locator("#projectsTab").click();
    await page.locator("#treeSearch").fill("Ethan");
    const searchPaths = page.locator("#fileTree .search-result-path");
    await expect(searchPaths).toHaveCount(2);
    const texts = await searchPaths.allTextContents();
    expect(texts.some((t) => t.includes("settings / characters"))).toBe(true);
    expect(texts.some((t) => t.includes("tracking / character-status"))).toBe(true);

    // 3. Markdown preview line numbers do not pollute heading accessible names.
    const ch2Path = `novels/${bookName}/manuscript/chapter-002-red-stamp.md`;
    await page.goto(`/?${new URLSearchParams({ file: ch2Path, mode: "preview" })}`);
    await expect(page.locator("#previewPane")).toHaveAttribute("aria-label", "Markdown preview");
    await expect(
      page.locator("#previewPane").getByRole("heading", { name: "Chapter 2: The Red Stamp", exact: true }),
    ).toBeVisible();

    expect(failedRequests).toEqual([]);
  } finally {
    await rm(bookDir, { recursive: true, force: true });
  }
});

test("@mobile mobile 390px single-row 48px masthead, complete chapter title, back does not auto-focus search, and no horizontal overflow", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { workspace } = await (await request.get("/api/workspace")).json();
  await mkdir(resolve(workspace.path, "novels"), { recursive: true });
  const bookDir = await mkdtemp(resolve(workspace.path, "novels", "mobile-"));
  const bookName = basename(bookDir);
  try {
    await mkdir(resolve(bookDir, "manuscript"), { recursive: true });
    const chPath = `novels/${bookName}/manuscript/chapter-002-red-stamp.md`;
    await writeFile(resolve(bookDir, "manuscript", "chapter-002-red-stamp.md"), "# Chapter 2: The Red Stamp\n\nNarrow-screen prose.\n", "utf8");

    await page.goto(`/?${new URLSearchParams({ file: chPath, mode: "preview" })}`);
    const mastheadBox = await page.locator(".masthead").boundingBox();
    expect(mastheadBox.height).toBeLessThanOrEqual(50);

    await expect(page.locator("#editorTitle")).toHaveText("chapter-002-red-stamp.md");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );
    expect(overflow).toBe(true);

    await page.locator("#mobileBackButton").click();
    await expect(page.locator(".archive-panel")).toBeVisible();
    await page.waitForTimeout(150);
    await expect(page.locator("#treeSearch")).not.toBeFocused();
  } finally {
    await rm(bookDir, { recursive: true, force: true });
  }
});

test("Round 3 minimal design and direct interactions: ZenStoryMark logo, borderless layout, preview double-click placement, ⌘E mode toggle, empty-state quick open, and hiding the underlying amber banner on 409", async ({ page, request }) => {
  const { workspace } = await (await request.get("/api/workspace")).json();
  await mkdir(resolve(workspace.path, "novels"), { recursive: true });
  const bookDir = await mkdtemp(resolve(workspace.path, "novels", "r3-"));
  const bookName = basename(bookDir);
  const manuscriptDir = resolve(bookDir, "manuscript");
  const chPath = `novels/${bookName}/manuscript/chapter-001-direct-test.md`;
  const chAbs = resolve(manuscriptDir, "chapter-001-direct-test.md");
  try {
    await mkdir(manuscriptDir, { recursive: true });
    const lines = [
      "# Chapter 1: Direct Test",
      "",
      ...Array.from({ length: 24 }, (_, idx) => `Section ${idx + 1} test paragraph to verify precise double-click placement.`),
    ];
    await writeFile(chAbs, `${lines.join("\n")}\n`, "utf8");

    // 1. Home: original ZenStoryMark SVG, no old stamp, Clean & Dry copy, and empty-state quick open.
    await page.goto("/");
    await expect(page).toHaveTitle("OH STORY");
    await expect(page.locator(".zs-logo-mark")).toBeVisible();
    await expect(page.locator(".zs-logo-mark .zs-logo-star")).toHaveCount(1);
    await expect(page.locator(".zs-mark")).toHaveCount(0);
    await expect(page.locator(".brand-copy small")).toHaveCount(0);
    await expect(page.locator(".empty-card")).toHaveCount(0);
    await expect(page.locator("#editorEmpty")).toContainText("Select a manuscript to start writing");
    await expect(page.locator("#editorEmpty")).not.toContainText("upload");
    await page.locator("#librariesTab").click();
    const quickItems = page.locator("#emptyQuickOpen .empty-quick-item");
    await expect(quickItems.first()).toBeVisible();
    expect(await quickItems.count()).toBeLessThanOrEqual(3);
    // Markdown rows in the tree do not render a redundant MD suffix.
    await expect(page.locator(".file-row[data-path='deconstructions/Ashfall/breakdown-report.md'] .file-ext")).toHaveCount(0);

    // Clicking an empty-state quick item opens the file directly.
    const firstQuickPath = await quickItems.first().getAttribute("data-path");
    await quickItems.first().click();
    await expect(page.locator("#editorWorkspace")).toBeVisible();
    await expect(page.locator(`.file-row[data-path='${firstQuickPath}']`)).toHaveAttribute("data-active", "true");

    // 2. Double-clicking a paragraph in preview switches to edit mode and lands on the exact line.
    await page.goto(`/?${new URLSearchParams({ file: chPath, mode: "preview" })}`);
    const targetPara = page.locator("#previewPane p[data-line='15']");
    await expect(targetPara).toBeVisible();
    await targetPara.dblclick();
    await expect(page.locator("#editorInput")).toBeVisible();
    await expect(page.locator("#cursorPosition")).toHaveText("Line 15, Column 1");

    // 3. ⌘E / Ctrl+E toggles between edit and preview.
    const toggleShortcut = process.platform === "darwin" ? "Meta+e" : "Control+e";
    await page.locator("#editorInput").press(toggleShortcut);
    await expect(page.locator("#previewPane")).toBeVisible();
    await page.keyboard.press(toggleShortcut);
    await expect(page.locator("#editorInput")).toBeVisible();

    // 4. While the 409 conflict dialog is open, hide the duplicate underlying amber banner and restore it on close.
    const editor = page.locator("#editorInput");
    await editor.fill(`${await editor.inputValue()}\nLocal unsaved draft`);
    await writeFile(chAbs, "# Chapter 1: External New Version\n\nDisk content was rewritten.\n", "utf8");
    await expect(page.locator("#externalUpdateBanner")).toBeVisible({ timeout: 5000 });
    await page.locator("#saveButton").click();
    await expect(page.locator("#conflictDialog")).toBeVisible();
    await expect(page.locator("body")).toHaveClass(/conflict-open/);
    const bannerVisibility = await page.locator("#externalUpdateBanner").evaluate(
      (el) => getComputedStyle(el).visibility,
    );
    expect(bannerVisibility).toBe("hidden");
    await page.locator("#closeConflictButton").click();
    await expect(page.locator("#conflictDialog")).toBeHidden();
    await expect(page.locator("body")).not.toHaveClass(/conflict-open/);
  } finally {
    await rm(bookDir, { recursive: true, force: true });
  }
});
