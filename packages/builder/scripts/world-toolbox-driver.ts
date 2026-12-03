import type { Locator, Page } from "playwright-core";

// Opens or closes the street edit tools in the world dock, leaving it as it is when it already matches.
export async function openIntervene(scope: Page | Locator, open = true): Promise<void> {
  const editMode = scope.getByRole("button", { name: "Edit world", exact: true });
  if (await editMode.count()) {
    const target = open ? editMode : scope.getByRole("button", { name: "Live", exact: true });
    if (await target.getAttribute("aria-pressed") !== "true") await target.click();
    return;
  }
  const toggle = scope.getByRole("button", { name: "Intervene", exact: true });
  if ((await toggle.getAttribute("aria-expanded") === "true") !== open) await toggle.click();
}
