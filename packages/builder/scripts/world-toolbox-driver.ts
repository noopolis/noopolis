import type { Locator, Page } from "playwright-core";

// Opens or closes the Intervene list in the world toolbox, leaving it as it is when it already matches.
export async function openIntervene(scope: Page | Locator, open = true): Promise<void> {
  const toggle = scope.getByRole("button", { name: "Intervene", exact: true });
  if ((await toggle.getAttribute("aria-expanded") === "true") !== open) await toggle.click();
}
