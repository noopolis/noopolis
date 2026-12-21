// V33 What changed? on Amsterdam: Key decision opens the observer's evidence of recorded facts only, the person's view
// keeps what reached them, a fact opens its record, and a saved moment's address reopens the same view on a new page.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const axeSource = readFile(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
interface Axe { run(context: object, options: object): Promise<{ violations: { id: string; impact?: string | null }[] }> }

// Serious and critical WCAG 2.2 AA findings in the sheet and the evidence bar.
async function axeViolations(page: Page): Promise<string[]> {
  await page.addScriptTag({ content: await axeSource });
  return page.evaluate(async () => {
    const axe = (window as Window & { axe?: Axe }).axe;
    if (!axe) throw Error("axe-core did not load");
    const result = await axe.run({ include: [["#inspector"], [".v33-evidence-bar"]] },
      { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return result.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id);
  });
}

const RECORDS = ["Activity log", "Conversation", "Delivered message", "Observation", "Mind run"];

async function evidence(page: Page): Promise<{ view: string | null; verdict: string; sources: string[] }> {
  const sheet = page.locator("#inspector [data-evidence-view]");
  await sheet.waitFor();
  return {
    view: await sheet.getAttribute("data-evidence-view"),
    verdict: await sheet.locator(".v33-evidence-verdict strong").innerText(),
    sources: await sheet.locator("button.v33-evidence-fact").evaluateAll((els) => els.map((el) => el.getAttribute("data-source") ?? "")),
  };
}

describe.skipIf(!driver)("V33 What changed? evidence and saved moments", () => {
  let browser: Browser;
  let site: StaticSite;

  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => {
      await browser.close();
      await site.close();
    };
  });

  test("Key decision, both views, a fact's record and a saved moment reopened from its address", { timeout: 180_000 }, async () => {
    const amsterdam: Society = validateSociety(registryDocument("society/amsterdam"));
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openWithWorkspace(page, `${site.origin}canvas/?project=${amsterdam.id}#world`, { ...emptyWorkspace(), active: amsterdam.id, societies: [amsterdam] });
    await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 60_000 });
    await page.locator('[data-v33-tool="find"]').click();
    const find = page.locator(".v33-tool-dock-find");
    await find.getByLabel("Search people or places").fill("Anneke");
    await find.getByRole("button", { name: /Anneke de Vries/ }).first().click();
    const inspector = page.locator('#inspector[data-v33-sheet="person"]');
    await inspector.waitFor({ state: "visible" });

    await inspector.locator('[data-v33-person-nav="decision"]').click();
    assert.equal(await inspector.getAttribute("data-v33-view"), "decision");
    assert.equal(await inspector.locator(".v33-sheet-head h2").innerText(), "What changed?");
    // The evidence bar takes the playback bar's place, at its size, and the playback bar is hidden, not removed.
    const bar = page.getByRole("toolbar", { name: "Evidence" });
    await bar.waitFor();
    assert.equal(await page.locator(".live-dock").evaluate((el) => getComputedStyle(el).visibility), "hidden");
    const [barBox, dockBox] = await Promise.all([bar.boundingBox(), page.locator(".live-dock").boundingBox()]);
    assert.ok(barBox && dockBox && Math.abs(barBox.x - dockBox.x) < 1 && Math.abs(barBox.width - dockBox.width) < 1, "bar on the dock");
    assert.match(await bar.innerText(), /Anneke[\s\S]*\d{2}:\d{2} · Live[\s\S]*Save moment/u);
    // The observer reads records only: the live view's guessed feelings and thoughts never appear as evidence.
    await inspector.locator("button.v33-evidence-fact").first().waitFor();
    const observer = await evidence(page);
    assert.equal(observer.view, "observer");
    assert.ok(["Plan change unknown", "Decision on record"].includes(observer.verdict), observer.verdict);
    assert.ok(observer.sources.length > 0 && observer.sources.every((s) => RECORDS.includes(s)), observer.sources.join(", "));

    await inspector.getByRole("group", { name: "Whose evidence" }).getByRole("button", { name: "Anneke’s view" }).click();
    await inspector.locator('[data-evidence-view="own"]').waitFor();
    const own = await evidence(page);
    assert.match(own.verdict, /^Known at \d{2}:\d{2}$/);
    assert.ok(!own.sources.includes("Activity log") && !own.sources.includes("Mind run"), own.sources.join(", "));

    // A fact opens its record and Back returns to the view it came from.
    await inspector.getByRole("button", { name: "Observer" }).click();
    await inspector.locator("button.v33-evidence-fact").first().click();
    assert.equal(await inspector.getAttribute("data-v33-view"), "decision-fact");
    await inspector.locator(".v33-evidence-verdict").getByText("Recorded fact").waitFor();
    await inspector.getByRole("button", { name: "Back to evidence" }).last().click();
    await inspector.locator('[data-evidence-view="observer"]').waitFor();

    // Save moment writes the address; a fresh page at that address opens the person on the same view and tick.
    await inspector.getByRole("button", { name: "Anneke’s view" }).click();
    await bar.getByRole("button", { name: "Save moment" }).click();
    await inspector.locator('[data-v33-decision="reopen"]').waitFor();
    assert.match(await bar.innerText(), /· Recorded[\s\S]*Evidence/u);
    const saved = new URL(page.url()).searchParams.get("moment") ?? "";
    assert.match(saved, /^anneke-de-vries~own~\d+$/);
    // Closing the sheet brings the playback bar back as it was.
    const tick = await page.locator(".live-dock").getAttribute("data-live-tick");
    await page.getByRole("button", { name: "Close inspector" }).click();
    await bar.waitFor({ state: "detached" });
    assert.equal(await page.locator(".live-dock").evaluate((el) => getComputedStyle(el).visibility), "visible");
    assert.equal(await page.locator(".live-dock").getAttribute("data-live-tick"), tick);
    await page.getByRole("button", { name: /^(Play|Pause) live simulation$/ }).waitFor();
    const again = await context.newPage();
    again.on("pageerror", (err) => errors.push(err.message));
    await again.goto(page.url());
    const reopened = again.locator('#inspector[data-v33-sheet="person"] [data-evidence-view="own"]');
    await reopened.waitFor({ timeout: 60_000 });
    await again.locator('[data-v33-decision="follow-clock"]').waitFor();
    // A narrow screen shows the sheet only when asked: the saved address asks.
    const narrow = await context.newPage();
    await narrow.setViewportSize({ width: 834, height: 1194 });
    narrow.on("pageerror", (err) => errors.push(err.message));
    await narrow.goto(page.url());
    await narrow.locator('#inspector [data-evidence-view="own"]').waitFor({ state: "visible", timeout: 60_000 });
    assert.deepEqual(await axeViolations(narrow), [], "What changed? on a narrow screen, WCAG AA");
    assert.deepEqual(errors, []);
    await context.close();
  });
});
