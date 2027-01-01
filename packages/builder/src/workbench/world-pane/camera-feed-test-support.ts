// What the tests of the camera pages' views share: cities with cameras, and the way to a feed.
import type { Page } from "playwright-core";
import { addCamera, installCameraService, setDuty, validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";

export const panel = (page: Page) => page.locator(".v33-systems-panel");
export const angle = (page: Page, which: "overhead" | "desk") => panel(page).locator(`[role="radio"][data-angle="${which}"]`);

/** Amsterdam with its station in City hall and a camera there and in the bank; with the lobby's too, which is off. */
export function station(lobby?: "on" | "off"): Society {
  const society = validateSociety(registryDocument("society/amsterdam"));
  installCameraService(society, "stadhuis");
  addCamera(society, "herengracht-bank", "Bank");
  addCamera(society, "stadhuis", "City hall");
  if (lobby) addCamera(society, "gvb-dispatch", "Lobby").active = lobby === "on";
  return validateSociety(society);
}
export const watch = (page: Page, who: string) => panel(page).getByLabel("Watching as").selectOption(who === "designer" ? "designer" : `role:${who}`);
/** Amsterdam with cameras in three places, and in a home, which has no front desk or plant. */
export function society() {
  const s = validateSociety(registryDocument("society/amsterdam"));
  installCameraService(s, "stadhuis");
  addCamera(s, "herengracht-bank", "Bank");
  addCamera(s, "stadhuis", "City hall");
  addCamera(s, "gvb-dispatch", "Lobby");
  addCamera(s, s.teams.find((team) => team.id.startsWith("home-"))?.id ?? "", "Home");
  setDuty(s, s.people[0]?.id ?? "", "operator");
  return validateSociety(s);
}
export async function openFeed(page: Page, name: string, onWall?: () => Promise<void>): Promise<void> {
  await page.locator('.orbit-pane[data-map-tiles-pending="0"]').first().waitFor({ timeout: 90_000 });
  for (const selector of ['[data-v33-tool="measure"]', '[data-measure="systems"]', '[data-sys-card="services"]', '[data-sys-card="feeds"]']) {
    const control = page.locator(selector);
    await control.waitFor({ state: "visible" });
    await control.click();
  }
  await panel(page).getByLabel("Watching as").selectOption("role:operator");
  await panel(page).locator('[data-watching="preview"]').waitFor({ state: "visible" });
  await onWall?.();
  const open = panel(page).getByRole("button", { name: `Open ${name}` });
  await open.waitFor({ state: "visible" });
  await open.click();
  await panel(page).locator('[data-feed="live"]').waitFor({ timeout: 90_000 });
}
export const tileEye = (page: Page) => page.locator(".v33-cam-render").first().evaluate((el) => ({ eye: el.getAttribute("data-eye"), low: el.querySelector(".orbit-pane")?.hasAttribute("data-camera-low") ?? false }));
export async function pick(page: Page, which: "overhead" | "desk"): Promise<void> {
  await angle(page, which).click();
  await page.waitForFunction((want) => (document.querySelector(".v33-cam-render")?.getAttribute("data-eye") === "desk") === want, which === "desk", { timeout: 90_000 });
  await page.locator(".v33-cam-render .orbit-pane" + (which === "desk" ? "[data-camera-low]" : ":not([data-camera-low])")).waitFor({ timeout: 90_000 });
}
/** From any camera page back to the wall, and into a camera again. */
export async function reopen(page: Page, name: string): Promise<void> {
  const open = panel(page).getByRole("button", { name: `Open ${name}` });
  for (let step = 0; step < 5 && !(await open.isVisible()); step++) {
    if (await page.locator('[data-sys-card="feeds"]').isVisible()) await page.locator('[data-sys-card="feeds"]').click(); else await panel(page).getByRole("button", { name: "Back" }).click();
  }
  await open.click();
  await panel(page).locator('[data-feed="live"]').waitFor({ timeout: 90_000 });
}
/** The plan direction the open feed renders. */
export const lensOf = (page: Page) => page.locator(".v33-cam-render .orbit-pane").first().evaluate((pane) => (pane.getAttribute("data-lens") ?? "").split(" ").map(Number));
/** Degrees between two plan directions. */
export const apart = (a: readonly number[], b: readonly number[]): number => Math.abs(Math.atan2((a[0] ?? 0) * (b[1] ?? 0) - (a[1] ?? 0) * (b[0] ?? 0), (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0))) * 180 / Math.PI;
