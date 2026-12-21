// Semantic Playwright helpers for the scrolling New simulation page.
// Uses ARIA roles, aria-expanded/aria-controls, and form labels rather than CSS class internals.
import assert from "node:assert/strict";
import type { Locator, Page } from "playwright-core";

export interface StartWorldOptions {
  rename?: string;
  residents?: "populated" | "empty";
  tap?: boolean;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function press(target: Locator, tap = false): Promise<void> {
  if (tap) await target.tap();
  else await target.click();
}

/** Waits for the scrolling New simulation stage (`#blank-project` + `Filter worlds` tablist). */
export async function waitForNewSimulation(page: Page): Promise<Locator> {
  const root = page.locator("#blank-project");
  await root.waitFor({ state: "visible" });
  await root.getByRole("tablist", { name: "Filter worlds" }).waitFor({ state: "visible" });
  return root;
}

/** Finds a world row trigger (`button[aria-expanded][aria-controls]`) by exact world title or pattern. */
export function worldRowTrigger(page: Page, name: string | RegExp): Locator {
  const root = page.locator("#blank-project");
  const triggers = root.locator("button[aria-expanded][aria-controls]");
  if (typeof name === "string") {
    const exact = new RegExp(`^${escapeRegExp(name)}$`);
    return triggers.filter({ has: page.locator("strong, h2, h3", { hasText: exact }) }).first();
  }
  return triggers.filter({ hasText: name }).first();
}

/** Ensures the named world row is expanded and returns its controlled detail panel (`aria-controls`). */
export async function openWorldRow(page: Page, name: string | RegExp, tap = false): Promise<Locator> {
  const trigger = worldRowTrigger(page, name);
  await trigger.waitFor({ state: "visible" });
  if ((await trigger.getAttribute("aria-expanded")) !== "true") {
    await press(trigger, tap);
    await page.waitForFunction(
      (el) => el?.getAttribute("aria-expanded") === "true",
      await trigger.elementHandle(),
    );
  }
  const panelId = await trigger.getAttribute("aria-controls");
  assert.ok(panelId, `world row trigger for ${String(name)} must declare aria-controls`);
  const panel = page.locator(`#${panelId}`);
  await panel.waitFor({ state: "visible" });
  return panel;
}

/** Expands the inline Options section inside an already-open world row panel. */
export async function openRowOptions(panel: Locator, tap = false): Promise<Locator> {
  const toggle = panel.getByRole("button", { name: /^(Options|Hide options)$/ });
  await toggle.waitFor({ state: "visible" });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") {
    await press(toggle, tap);
  }
  const nameInput = panel.getByRole("textbox", { name: "Simulation name" });
  await nameInput.waitFor({ state: "visible" });
  return panel;
}

/** Opens the named world row, applies optional rename/residents settings, and clicks its single Start button. */
export async function startWorld(page: Page, name: string | RegExp, opts: StartWorldOptions = {}): Promise<void> {
  const panel = await openWorldRow(page, name, opts.tap);
  if (opts.rename !== undefined || opts.residents !== undefined) {
    await openRowOptions(panel, opts.tap);
    if (opts.rename !== undefined) {
      await panel.getByRole("textbox", { name: "Simulation name" }).fill(opts.rename);
    }
    if (opts.residents === "empty") {
      await press(panel.getByRole("group", { name: "Residents" }).getByRole("button", { name: "Empty map", exact: true }), opts.tap);
    } else if (opts.residents === "populated") {
      await press(panel.getByRole("group", { name: "Residents" }).getByRole("button", { name: /^With residents/ }), opts.tap);
    }
  }
  const start = panel.getByRole("button", { name: /^Start / });
  assert.equal(await start.count(), 1, "expanded world row must expose exactly one Start button");
  await press(start, opts.tap);
}

/** Verifies every visible cover image inside `#blank-project` is loaded and compact (no giant pixelated backdrop). */
export async function assertCompactCovers(page: Page): Promise<void> {
  const stats = await page.locator("#blank-project img").evaluateAll((imgs) =>
    imgs
      .filter((img) => {
        const rect = img.getBoundingClientRect();
        const style = getComputedStyle(img);
        return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.opacity !== "0";
      })
      .map((img) => {
        const el = img as HTMLImageElement;
        const rect = el.getBoundingClientRect();
        return {
          src: el.currentSrc || el.src,
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          naturalWidth: el.naturalWidth,
        };
      }),
  );
  assert.ok(stats.length > 0, "New simulation must render visible cover thumbnails");
  for (const img of stats) {
    assert.ok(img.naturalWidth > 0, `cover image failed to load: ${img.src}`);
    assert.ok(img.width <= 400, `cover image must stay compact (<= 400px), got ${img.width}px for ${img.src}`);
    assert.ok(img.width <= img.naturalWidth, `cover image must not upscale past naturalWidth (${img.naturalWidth}px): ${img.width}px`);
  }
}
