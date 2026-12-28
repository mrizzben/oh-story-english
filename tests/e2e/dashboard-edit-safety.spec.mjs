import { rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const files = {
  conflict: "deconstructions/Ashfall/dashboard-edit-conflict.md",
  retry: "deconstructions/Ashfall/dashboard-edit-retry.md",
  deleteConflict: "deconstructions/Ashfall/dashboard-delete-conflict.md",
};
const original = "# Edit Safety\n\nDisk draft.\n";
const documentUrl = (file) => `/?${new URLSearchParams({ file, mode: "edit" })}`;

let workspacePath;

test.beforeEach(async ({ request }) => {
  const { workspace } = await (await request.get("/api/workspace")).json();
  workspacePath = workspace.path;
  await Promise.all(Object.values(files).map((file) => writeFile(resolve(workspacePath, file), original)));
});

test.afterEach(async () => {
  await Promise.all(Object.values(files).map((file) => rm(resolve(workspacePath, file), { force: true })));
});

test("external changes trigger a save conflict with copy, close-and-continue, load disk version, and overwrite save", async ({ page, request }) => {
  await page.goto(documentUrl(files.conflict));
  await expect(page.locator("#editorInput")).toHaveValue(original);

  const draft = `${original}\nUnsaved dashboard changes.`;
  const external = "# New version from an external program\n\nDisk content must not be overwritten by an old version.\n";
  await page.locator("#editorInput").fill(draft);
  await writeFile(resolve(workspacePath, files.conflict), external);
  await page.locator("#saveButton").click();

  const conflictDialog = page.locator("#conflictDialog");
  await expect(conflictDialog).toBeVisible();
  await expect(page.locator("#editorInput")).toHaveValue(draft);
  await expect(page.locator("#dirtyStatus")).toContainText("Unsaved");
  expect((await (await request.get(`/api/file?path=${encodeURIComponent(files.conflict)}`)).json()).content)
    .toBe(external);

  // Initial focus must never land on the destructive overwrite button.
  await expect(page.locator("#forceSaveConflictButton")).not.toBeFocused();

  // Closing returns to editing with the draft intact.
  await page.locator("#closeConflictButton").click();
  await expect(conflictDialog).toBeHidden();
  await expect(page.locator("#editorInput")).toHaveValue(draft);
  await expect(page.locator("#saveButton")).toBeEnabled();

  // Saving again returns 409; choosing overwrite writes the draft and breaks the loop.
  await page.locator("#saveButton").click();
  await expect(conflictDialog).toBeVisible();
  await conflictDialog.getByRole("button", { name: "Overwrite with my changes" }).click();
  await expect(conflictDialog).toBeHidden();
  await expect(page.locator("#dirtyStatus")).toContainText("Saved");
  await expect(page.locator("#toastRegion")).toContainText("Overwrote");
  expect((await (await request.get(`/api/file?path=${encodeURIComponent(files.conflict)}`)).json()).content)
    .toBe(draft);

  // Create another external conflict and choose load disk version.
  const draft2 = `${draft}\nSecond-round local draft.`;
  const external2 = "# Second update from an external program\n\nLoad confirmed.\n";
  await page.locator("#editorInput").fill(draft2);
  await writeFile(resolve(workspacePath, files.conflict), external2);
  await page.locator("#saveButton").click();
  await expect(conflictDialog).toBeVisible();
  await conflictDialog.getByRole("button", { name: "Load disk version" }).click();
  await expect(conflictDialog).toBeHidden();
  await expect(page.locator("#editorInput")).toHaveValue(external2);
  await expect(page.locator("#dirtyStatus")).toContainText("Saved");
  await expect(page.locator("#saveButton")).toBeDisabled();
});

test("temporary save failure keeps the draft and retrying saves to disk", async ({ page, request }) => {
  let failedOnce = false;
  await page.route("**/api/file", async (route) => {
    if (route.request().method() === "PUT" && !failedOnce) {
      failedOnce = true;
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "temporary_failure", message: "Simulated temporary save failure" } }),
      });
      return;
    }
    await route.continue();
  });

  await page.goto(documentUrl(files.retry));
  const draft = `${original}\nShould save after the network recovers.`;
  await page.locator("#editorInput").fill(draft);
  await page.locator("#saveButton").click();

  await expect(page.locator("#toastRegion")).toContainText("Simulated temporary save failure");
  await expect(page.locator("#editorInput")).toHaveValue(draft);
  await expect(page.locator("#dirtyStatus")).toContainText("Unsaved");
  await expect(page.locator("#saveButton")).toBeEnabled();
  expect((await (await request.get(`/api/file?path=${encodeURIComponent(files.retry)}`)).json()).content)
    .toBe(original);

  await page.locator("#saveButton").click();
  await expect(page.locator("#dirtyStatus")).toContainText("Saved");
  await expect(page.locator("#toastRegion")).toContainText("Saved dashboard-edit-retry.md");
  expect((await (await request.get(`/api/file?path=${encodeURIComponent(files.retry)}`)).json()).content)
    .toBe(draft);
});

test("deleting a file changed externally is rejected while keeping the new disk version and editor open", async ({ page, request }) => {
  await page.goto(documentUrl(files.deleteConflict));
  await expect(page.locator("#editorInput")).toHaveValue(original);

  const external = "# External update before deletion\n\nThis new version must be preserved.\n";
  await writeFile(resolve(workspacePath, files.deleteConflict), external);
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("#deleteButton").click();

  await expect(page.locator("#toastRegion")).toContainText("Reload before deleting");
  await expect(page.locator("#editorWorkspace")).toBeVisible();
  await expect(page.locator("#editorInput")).toHaveValue(original);
  await expect(page.locator("#deleteButton")).toBeEnabled();
  const persisted = await request.get(`/api/file?path=${encodeURIComponent(files.deleteConflict)}`);
  expect(persisted.status()).toBe(200);
  expect((await persisted.json()).content).toBe(external);
});
