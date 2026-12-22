import type { Locator, Page } from "playwright-core";

// Open the street finder the way a person does: through the V33 World tools (Find, then Open map finder) on a
// project page, or through the map's own Find a place button where those tools are absent (the Library preview).
export async function openPlaceFinder(scope: Page | Locator): Promise<Locator> {
  // The World tools sit over the pane, outside the engine's own view, so look for them on the page.
  const page: Page = "goto" in scope ? scope : scope.page();
  const find = page.locator(".v33-tools-bar").getByRole("button", { name: "Find", exact: true });
  const own = scope.getByRole("button", { name: "Find a place", exact: true });
  await find.or(own).first().waitFor();
  if (await find.isVisible()) {
    await scope.locator(".city-place-locator").waitFor({ state: "attached" });
    // Find may still be open from an earlier step (Add to world); a second press would close it.
    if ((await find.getAttribute("aria-expanded")) !== "true") await find.click();
    await page.getByRole("button", { name: "Open map finder", exact: true }).click();
  } else await own.click();
  const dialog = scope.getByRole("dialog", { name: "Find a place", exact: true });
  await dialog.getByRole("combobox").waitFor();
  return dialog;
}

export async function choosePlace(scope: Page | Locator, id: string): Promise<void> {
  const panel = await openPlaceFinder(scope);
  await panel.locator('[role="option"][data-place-id="' + id + '"]').click();
}
