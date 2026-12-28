import { rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const files = {
  lf: "deconstructions/Ashfall/dashboard-table-lf.md",
  crlf: "deconstructions/Ashfall/dashboard-table-crlf.md",
  boundaries: "deconstructions/Ashfall/dashboard-table-boundaries.md",
};

const wideHeader = ["Left", "Center", "Right", ...Array.from({ length: 9 }, (_, index) => `Wide ${index + 1}`)];
const wideDivider = [":---", ":---:", "---:", ...Array.from({ length: 9 }, () => "---")];
const wideRow = [
  "**bold**",
  "`alpha\\|beta`",
  "text\\|pipe",
  "<img src=x onerror=alert(1)>",
  ...Array.from({ length: 8 }, (_, index) => `Long English cell ${index + 1} used to verify narrow-screen horizontal scrolling`),
];
const wideRow2 = wideHeader.map((_, index) => `Second row ${index + 1}`);
const wideTable = [
  "# Table Preview",
  "",
  `| ${wideHeader.join(" | ")} |`,
  `| ${wideDivider.join(" | ")} |`,
  `| ${wideRow.join(" | ")} |`,
  `| ${wideRow2.join(" | ")} |`,
  "",
].join("\n");

const boundaryMarkdown = [
  "A plain paragraph | even with a pipe is not a table",
  "",
  "| Mismatched header | Second column |",
  "| --- |",
  "| Should not | render |",
  "",
  "```md",
  "| Code | Fence |",
  "| --- | --- |",
  "| Keep | Verbatim |",
  "```",
  "",
  "Name | Count | Notes",
  ":- | :-: | ---:",
  "Short row | 1",
  "Long row | 2 | Kept | Dropped",
  "## Adjacent heading | not a data row",
  "- Adjacent list | also not a data row",
].join("\n");

const documentUrl = (file) => `/?${new URLSearchParams({ file, mode: "preview" })}`;

test.beforeEach(async ({ request }) => {
  const { workspace } = await (await request.get("/api/workspace")).json();
  await Promise.all([
    writeFile(resolve(workspace.path, files.lf), wideTable),
    writeFile(resolve(workspace.path, files.crlf), wideTable.replaceAll("\n", "\r\n")),
    writeFile(resolve(workspace.path, files.boundaries), boundaryMarkdown),
  ]);
});

test.afterEach(async ({ request }) => {
  const { workspace } = await (await request.get("/api/workspace")).json();
  await Promise.all(Object.values(files).map((file) => rm(resolve(workspace.path, file), { force: true })));
});

test("@mobile LF and CRLF tables preserve semantics, line numbers, inline formatting, and narrow-screen layout", async ({ page }, testInfo) => {
  for (const file of [files.lf, files.crlf]) {
    await page.goto(documentUrl(file));
    const preview = page.locator("#previewPane");
    const table = preview.locator("table");
    await expect(table).toHaveCount(1);
    await expect(table.locator("thead th")).toHaveCount(wideHeader.length);
    await expect(table.locator("tbody tr")).toHaveCount(2);
    await expect(table.locator("tbody tr").first().locator("td")).toHaveCount(wideHeader.length);
    await expect(table.locator("strong")).toHaveText("bold");
    await expect(table.locator("code")).toHaveText("alpha|beta");
    await expect(table.locator("tbody tr").first().locator("td").nth(2)).toHaveText("text|pipe");
    await expect(table).toContainText("<img src=x onerror=alert(1)>");
    await expect(table.locator("img")).toHaveCount(0);
    expect(await table.locator("[data-line]").evaluateAll((nodes) => nodes.map((node) => node.dataset.line)))
      .toEqual(["3", "5", "6"]);

    const alignments = await table.locator("tbody tr").first().locator("td").evaluateAll((cells) =>
      cells.slice(0, 3).map((cell) => getComputedStyle(cell).textAlign));
    expect(alignments).toEqual(["left", "center", "right"]);

    const layout = await table.evaluate((element) => {
      const scroller = element.parentElement;
      const previewPane = document.querySelector("#previewPane");
      return {
        overflowX: getComputedStyle(scroller).overflowX,
        scrollerClientWidth: scroller.clientWidth,
        scrollerScrollWidth: scroller.scrollWidth,
        previewClientWidth: previewPane.clientWidth,
        previewScrollWidth: previewPane.scrollWidth,
      };
    });
    expect(layout.overflowX).toBe("auto");
    expect(layout.scrollerScrollWidth).toBeGreaterThan(layout.scrollerClientWidth);
    expect(layout.previewScrollWidth).toBeLessThanOrEqual(layout.previewClientWidth + 1);

    const tableColors = () => table.locator("th").first().evaluate((cell) => ({
      backgroundColor: getComputedStyle(cell).backgroundColor,
      borderColor: getComputedStyle(cell).borderColor,
    }));
    const colorScheme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
    if (await colorScheme() === "dark") await page.locator("#themeButton").click();
    await expect.poll(colorScheme).toBe("light");
    const light = await tableColors();
    expect(light.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(light.borderColor).not.toBe("rgba(0, 0, 0, 0)");
    if (file === files.lf) {
      await page.screenshot({
        path: testInfo.outputPath(`table-${testInfo.project.name}-light.png`),
        fullPage: true,
      });
    }
    await page.locator("#themeButton").click();
    await expect.poll(colorScheme).toBe("dark");
    const dark = await tableColors();
    expect(dark.backgroundColor).not.toBe(light.backgroundColor);
    expect(dark.borderColor).not.toBe("rgba(0, 0, 0, 0)");
    if (file === files.lf) {
      await page.screenshot({
        path: testInfo.outputPath(`table-${testInfo.project.name}-dark.png`),
        fullPage: true,
      });
    }
  }
});

test("recognizes only valid tables; code fences and plain pipes stay verbatim, malformed rows normalize to header columns", async ({ page }) => {
  await page.goto(documentUrl(files.boundaries));
  const preview = page.locator("#previewPane");
  await expect(preview.locator("table")).toHaveCount(1);
  await expect(preview.locator("p").first()).toHaveText("A plain paragraph | even with a pipe is not a table");
  await expect(preview).toContainText("| Mismatched header | Second column |");
  await expect(preview.locator("pre")).toHaveText([
    "| Code | Fence |",
    "| --- | --- |",
    "| Keep | Verbatim |",
  ].join("\n"));

  const table = preview.locator("table");
  await expect(table.locator("th")).toHaveText(["Name", "Count", "Notes"]);
  await expect(table.locator("tbody tr").first().locator("td")).toHaveText(["Short row", "1", ""]);
  await expect(table.locator("tbody tr").nth(1).locator("td")).toHaveText(["Long row", "2", "Kept"]);
  await expect(table.locator("tbody tr")).toHaveCount(2);
  await expect(preview.locator("h2")).toHaveText("Adjacent heading | not a data row");
  await expect(preview.locator("li")).toHaveText("Adjacent list | also not a data row");
});
