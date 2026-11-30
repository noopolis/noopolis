import type { Locator, Page } from "playwright-core";

// Open through the same toolbar button in the standalone editor and the Library preview.
export async function openPlaceFinder(scope: Page | Locator): Promise<Locator> {
  await scope.getByRole("button", { name: "Find a place", exact: true }).click();
  const dialog = scope.getByRole("dialog", { name: "Find a place", exact: true });
  await dialog.getByRole("combobox").waitFor();
  return dialog;
}

export async function choosePlace(scope: Page | Locator, id: string): Promise<void> {
  const panel = await openPlaceFinder(scope);
  await panel.locator('[role="option"][data-place-id="' + id + '"]').click();
}
