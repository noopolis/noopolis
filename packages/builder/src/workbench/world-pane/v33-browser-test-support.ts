// Browser helpers the V33 Build tests share: open a city on the static build, open Build, and axe-core at WCAG 2.2 AA.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import type { Browser, Page } from "playwright-core";
import { onTestFinished } from "vitest";
import { emptyWorkspace, type Society } from "@noopolis/model";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const axeSource = readFile(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
interface AxeResult { violations: { id: string; impact: string | null; nodes: { target: unknown[] }[] }[] }
interface Axe { run(context: object, options: object): Promise<AxeResult> }

export async function settle(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

export async function axeViolations(page: Page, include: string): Promise<string[]> {
  await settle(page);
  if (!(await page.evaluate(() => Boolean((window as Window & { axe?: Axe }).axe)))) await page.addScriptTag({ content: await axeSource });
  return page.evaluate(async (scope): Promise<string[]> => {
    const axe = (window as Window & { axe?: Axe }).axe;
    if (!axe) throw Error("axe-core did not load");
    const result = await axe.run({ include: [[scope]] },
      { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return result.violations.filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => v.id + ": " + v.nodes.map((n) => n.target.join(" ")).join(", "));
  }, include);
}

export async function openScene(browser: Browser, origin: string, society: Society, width = 1440, height = 900, before?: (page: Page) => Promise<unknown>, motion: "reduce" | "no-preference" = "reduce"): Promise<{ page: Page; errors: string[] }> {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: motion });
  try { onTestFinished(() => page.close().catch(() => undefined)); } catch { /* outside test context */ }
  return showScene(page, origin, society, before);
}

/** Opens a city in `page`, which stays open until whoever made it closes it. */
export async function showScene(page: Page, origin: string, society: Society, before?: (page: Page) => Promise<unknown>): Promise<{ page: Page; errors: string[] }> {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push("pageerror: " + (err.stack ?? err.message)));
  page.on("console", (msg) => { if (msg.type() === "error") errors.push("console.error: " + msg.text()); });
  await before?.(page);
  await openWithWorkspace(page, `${origin}canvas/?project=${society.id}#world`, { ...emptyWorkspace(), active: society.id, societies: [society] });
  try {
    await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: Number(process.env["NOOPOLIS_SCENE_WAIT"] ?? 90_000) });
  } catch (error) {
    const state = await page.locator(".orbit-pane").first().evaluate((n) => JSON.stringify({ layer: n.getAttribute("data-world-layer"), tick: n.getAttribute("data-live-tick") })).catch(() => "no world pane");
    await page.close().catch(() => undefined);
    throw new Error(`the world did not mount: ${errors.join(" | ") || "no page errors"}; ${state}`, { cause: error });
  }
  await settle(page);
  return { page, errors };
}

export async function openBuild(page: Page): Promise<void> {
  await page.locator('[data-v33-tool="build"]').click();
  await page.locator(".v33-tool-dock-build .v33-build-tiles").waitFor({ state: "visible" });
}
