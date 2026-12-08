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

// Page pixels for world points through the plan camera the street view stamps on its pane (`data-camera`, a
// cameraKey: size, scale, origin, right and down axes), so a test points where the app actually framed the city.
export async function planProjector(pane: Locator): Promise<(point: readonly number[]) => [number, number]> {
  const box = await pane.locator("#orbit").boundingBox();
  const [, , scale = 0, ox = 0, oy = 0, ...axes] = String(await pane.getAttribute("data-camera")).split(" ").map(Number);
  if (!box || !scale) throw new Error("the world pane shows no plan camera");
  const along = (point: readonly number[], axis: number[]) => point.reduce((sum, n, i) => sum + n * (axis[i] ?? 0), 0);
  return point => [box.x + ox + along(point, axes.slice(0, 3)) * scale, box.y + oy + along(point, axes.slice(3, 6)) * scale];
}
