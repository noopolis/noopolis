// Camera moves the Phone tab's browser tests share: follow a person, then save a close view of them.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "playwright-core";

/** Follows a person and waits for the camera to land on them. */
export async function follow(page: Page, name: string): Promise<void> {
  const button = page.locator("#inspector").getByRole("button", { name: "Follow " + name });
  if (await button.count()) await button.click();
  const pane = page.locator(".orbit-pane[data-following]").first();
  await pane.waitFor();
  await pane.and(page.locator("[data-camera-transition]")).waitFor({ timeout: 3000 }).catch(() => undefined);
  await page.locator(".orbit-pane[data-following]:not([data-camera-transition])").first().waitFor();
}

/** Zooms in `notches` wheel steps at a person's feet and saves the view around them as `<shots>/<name>.png`. */
export async function closeUp(page: Page, id: string, shots: string | undefined, name: string, notches = 5): Promise<void> {
  const tag = page.locator(`[data-orbit-id='${id}']`).first();
  const feet = async (): Promise<{ x: number; y: number }> => {
    const box = await tag.boundingBox();
    assert.ok(box, id + " has a name tag in the world");
    return { x: box.x + box.width / 2, y: box.y + box.height + 30 };
  };
  for (let i = 0; i < notches; i++) {
    const { x, y } = await feet();
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -200);
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  }
  const { x, y } = await feet();
  await page.mouse.move(5, 450);
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: join(shots, name + ".png"), clip: { x: Math.max(0, x - 260), y: Math.max(0, y - 200), width: 520, height: 400 } });
}

/** Turns the camera round the person it follows by about `degrees`, dragging with the right button over the world. */
export async function turn(page: Page, degrees: number): Promise<void> {
  const box = await page.locator(".orbit-pane").first().boundingBox();
  assert.ok(box, "the world is on screen");
  const x = box.x + box.width / 2, y = box.y + box.height * 0.8, px = (degrees * Math.PI / 180) / 0.009;
  await page.mouse.move(x, y);
  await page.mouse.down({ button: "right" });
  for (let i = 1; i <= 10; i++) await page.mouse.move(x - px * i / 10, y);
  await page.mouse.up({ button: "right" });
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}
