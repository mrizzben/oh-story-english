import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { expect, test } from "@playwright/test";

test("@mobile manuscript and range outline support previous, cross-link, and next chapter, and discover new chapters after the last one", async ({ page, request }) => {
  const { workspace } = await (await request.get("/api/workspace")).json();
  const booksRoot = resolve(workspace.path, "novels");
  await mkdir(booksRoot, { recursive: true });
  const book = await mkdtemp(resolve(booksRoot, "chapter-nav-"));
  const bookRelative = `novels/${basename(book)}`;
  const prevLink = page.locator("#prevChapter");
  const pairLink = page.locator("#pairChapter");
  const link = page.locator("#nextChapter");
  const open = (file) => page.goto(`/?${new URLSearchParams({ file: `${bookRelative}/${file}` })}`);
  try {
    const files = [
      "manuscript/chapter-002.md",
      "manuscript/chapter-010.md",
      "outline/chapter-002-005.md",
      "outline/chapter-003.md",
      "outline/chapter-007.md",
      "outline/volume-001.md",
    ];
    for (const dir of ["manuscript", "outline"]) await mkdir(resolve(book, dir));
    for (const file of files) await writeFile(resolve(book, file), file);

    await open(files[0]);
    await expect(prevLink).toBeHidden();
    await expect(pairLink).toHaveText("View outline");
    await expect(pairLink).toHaveAttribute("title", "chapter-002-005.md");
    await expect(link).toHaveText("Next chapter →");
    await page.locator("#editorInput").fill("Unsaved manuscript text");
    page.once("dialog", (dialog) => dialog.dismiss());
    await link.click();
    await expect(page.locator("#editorInput")).toHaveValue("Unsaved manuscript text");
    page.once("dialog", (dialog) => dialog.accept());
    await link.click();
    await expect(page.locator("#editorTitle")).toHaveText("chapter-010.md");
    await expect(prevLink).toHaveText("← Previous chapter");
    await expect(prevLink).toHaveAttribute("title", "chapter-002.md");
    await expect(link).toBeHidden();
    await writeFile(resolve(book, "manuscript/chapter-011.md"), "New chapter");
    const back = page.locator("#mobileBackButton");
    const openRow = async (file) => {
      if (await back.isVisible()) await back.click();
      await page.locator(`.file-row[data-path='${bookRelative}/${file}']`).click();
      await expect(page.locator("#editorTitle")).toHaveText(basename(file));
    };
    await openRow(files[0]);
    await openRow(files[1]);
    await expect(link).toHaveAttribute("title", "chapter-011.md");
    await writeFile(resolve(book, "manuscript/chapter-012.md"), "New chapter");
    await open("manuscript/chapter-011.md");
    await expect(link).toHaveAttribute("title", "chapter-012.md");
    await open(files[3]);
    await expect(link).toHaveAttribute("title", "chapter-002-005.md");
    await link.click();
    await expect(page.locator("#editorTitle")).toHaveText("chapter-002-005.md");
    await expect(pairLink).toHaveText("View manuscript");
    await expect(pairLink).toHaveAttribute("title", "chapter-002.md");
    await expect(link).toHaveText("Next chapter →");
    await link.click();
    await expect(page.locator("#editorTitle")).toHaveText("chapter-007.md");
    await expect(link).toBeHidden();
    await prevLink.click();
    await expect(page.locator("#editorTitle")).toHaveText("chapter-002-005.md");
    await pairLink.click();
    await expect(page.locator("#editorTitle")).toHaveText("chapter-002.md");
  } finally {
    await rm(book, { recursive: true, force: true });
  }
});
