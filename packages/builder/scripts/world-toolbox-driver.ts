import type { Locator, Page } from "playwright-core";

// Opens or closes the street edit tools in the world dock, leaving it as it is when it already matches.
export async function openIntervene(scope: Page | Locator, open = true): Promise<void> {
  const page = "page" in scope ? scope.page() : scope;
  const editMode = scope.getByRole("button", { name: "Edit world", exact: true });
  if (await editMode.isVisible()) {
    const target = open ? editMode : scope.getByRole("button", { name: "Live", exact: true });
    if (await target.getAttribute("aria-pressed") !== "true") await target.click();
    return;
  }
  const measure = page.locator('[data-v33-tool="measure"]');
  if (await measure.isVisible()) {
    if (!open) return;
    if (await measure.getAttribute("aria-expanded") !== "true") await measure.click();
    await page.locator('[data-measure="systems"]').click();
    await page.locator('.v33-systems-panel [data-sys-card="interventions"]').click();
    await page.locator('.v33-systems-panel [data-sys-field="edit-world"]').click();
    await scope.locator('.world-hud[data-world-mode="edit"]').waitFor();
    return;
  }
  const toggle = scope.getByRole("button", { name: "Intervene", exact: true });
  if ((await toggle.getAttribute("aria-expanded") === "true") !== open) await toggle.click();
}

// Opens .world-hud through Measure > Live trends when V33 hides it at rest.
export async function showWorldHud(scope: Page | Locator): Promise<void> {
  const page: Page = "goto" in scope ? scope : scope.page();
  const hud = scope.locator(".orbit-pane > .world-hud");
  if (!(await hud.isVisible())) {
    const measure = page.locator('[data-v33-tool="measure"]');
    if ((await measure.getAttribute("aria-expanded")) !== "true") await measure.click();
    await page.getByRole("button", { name: /^Live trends/ }).click();
    await hud.waitFor({ state: "visible" });
    if ((await measure.getAttribute("aria-expanded")) === "true") await measure.click();
  }
  const expand = hud.locator(".v33-hud-expand");
  if (await expand.isVisible() && (await expand.getAttribute("aria-expanded")) !== "true") await expand.click();
}

// Page pixels for world points through the plan camera the street view stamps on its pane (`data-camera`, a
// cameraKey: size, scale, origin, right and down axes), so a test points where the app actually framed the city.
export async function planProjector(pane: Locator): Promise<(point: readonly number[]) => [number, number]> {
  const box = await pane.locator("#orbit").boundingBox();
  const [, , scale = 0, ox = 0, oy = 0, ...axes] = String(await pane.getAttribute("data-camera")).split(" ").map(Number);
  if (!box || !scale) throw new Error("the world pane shows no plan camera");
  const along = (point: readonly number[], axis: number[]) => point.reduce((sum, n, i) => sum + n * (axis[i] ?? 0), 0);
  return point => [box.x + ox + along(point, axes.slice(0, 3)) * scale, box.y + oy + along(point, axes.slice(3, 6)) * scale];
}
