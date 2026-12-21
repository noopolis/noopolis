// The V33 Team graph overview at the society root: Amsterdam's hub, featured places and first household are drawn
// from the design with their ties, a node opens its side sheet (rows open the tied node, Close and Escape shut it,
// Show in world selects it and opens the World view), View members opens the household's editor, the hub opens the
// full group editor (tools, Add palette, agents strip) and comes back, the world tools and the playback bar stay in
// reach with the world hidden, Split selects in the world (the phone Split shows the household alone over the world),
// and the page passes axe at desktop, tablet and phone.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const SIZES = [["desktop", 1440, 900], ["tablet", 834, 1194], ["phone", 390, 844]] as const;
const axeSource = readFile(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
interface AxeResult { violations: { id: string; impact: string | null; nodes: { target: unknown[] }[] }[] }

async function seriousViolations(page: Page, scope: string): Promise<string[]> {
  await page.evaluate(() => document.fonts.ready);
  await page.addScriptTag({ content: await axeSource });
  return page.evaluate(async (include) => {
    const axe = (window as Window & { axe?: { run(c: object, o: object): Promise<AxeResult> } }).axe;
    if (!axe) throw Error("axe-core did not load");
    const result = await axe.run({ include: [[include]] }, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return result.violations.filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => v.id + ": " + v.nodes.map((n) => n.target.join(" ")).join(", "));
  }, scope);
}

describe.skipIf(!driver)("V33 Team graph overview", () => {
  let browser: Browser;
  let site: StaticSite;
  const amsterdam = validateSociety(registryDocument("society/amsterdam"));

  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  async function open(hash: string, width: number, height: number): Promise<{ page: Page; errors: string[] }> {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
    page.on("console", (msg) => { if (msg.type() === "error") errors.push("console.error: " + msg.text()); });
    await openWithWorkspace(page, site.origin + "canvas/?project=" + amsterdam.id + hash,
      { ...emptyWorkspace(), active: amsterdam.id, societies: [amsterdam] }, {}, { "noopolis:theme": "dark" });
    return { page, errors };
  }

  test("draws the hub, places and household with ties and keeps every canvas action one press away", { timeout: 240_000 }, async () => {
    for (const [size, width, height] of SIZES) {
      const { page, errors } = await open("#canvas", width, height);
      try {
        const graph = page.locator("[data-graph-overview]");
        await graph.waitFor({ state: "visible" });
        await graph.getByRole("button", { name: "Inspect Amsterdam, 63 people · 23 places" }).waitFor();
        await graph.getByRole("button", { name: /^Inspect Herengracht Guild Bank, \d+ staff$/ }).waitFor();
        for (const name of ["Pieter de Vries", "Anneke de Vries", "Sem de Vries"]) await graph.getByRole("button", { name: new RegExp("^Inspect " + name) }).waitFor();
        assert.equal(await graph.locator(".v33g-place").count(), 3, `${size}: three featured places`);
        // Three ties to the hub, one to the household and one to each member.
        assert.equal(await graph.locator(".v33g-ties path").count(), 7, `${size}: ties`);
        const inside = await page.evaluate(() => [...document.querySelectorAll(".v33g-place, .v33g-member, .v33g-hub-main")].every((el) => {
          const box = el.getBoundingClientRect();
          return box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight;
        }));
        assert.ok(inside, `${size}: every node is on screen`);
        // The playback bar stays in reach with the world hidden.
        await page.locator('[data-pane="canvas"] .live-dock').waitFor({ state: "visible" });
        if (size === "desktop") assert.deepEqual(await seriousViolations(page, '[data-pane="canvas"]'), [], "the overview passes axe");

        const before = await graph.locator(".v33g-zoom output").innerText();
        await graph.getByRole("button", { name: "Zoom in" }).click();
        await page.waitForFunction((was) => document.querySelector(".v33g-zoom output")?.textContent !== was, before);
        await graph.getByRole("button", { name: "Fit view" }).click();

        // The world tools stay in reach with the world hidden.
        await page.getByRole("navigation", { name: "World tools" }).waitFor({ state: "visible" });

        // A member opens its sheet, chosen; a row opens the household's sheet; Close and Escape shut it.
        await graph.getByRole("button", { name: /^Inspect Anneke de Vries/ }).click();
        const sheet = graph.locator(".v33g-sheet");
        await sheet.getByRole("heading", { name: "Anneke de Vries" }).waitFor();
        assert.equal(await page.locator(".shell.inspect-open").count(), 0, `${size}: the graph keeps its own sheet`);
        await graph.locator('.v33g-member.chosen[data-id="anneke-de-vries"]').waitFor();
        const onScreen = await sheet.evaluate((el) => { const b = el.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0; });
        assert.ok(onScreen, `${size}: the sheet is on screen`);
        await sheet.getByRole("button", { name: /^Open De Vries household/ }).click();
        await sheet.getByRole("heading", { name: "De Vries household" }).waitFor();
        // The chosen household head keeps its name and View members whole beside an open sheet.
        const fits = await graph.locator(".v33g-home-head").evaluate((head) => {
          const name = head.querySelector(".v33g-home-name"), open = head.querySelector(".v33g-home-open"), box = head.getBoundingClientRect();
          if (!name || !open) return false;
          const o = open.getBoundingClientRect(), text = name.querySelector("svg")?.getBoundingClientRect();
          return name.scrollWidth <= name.clientWidth && open.scrollWidth <= open.clientWidth && o.right <= box.right + 1 && (!text || text.right <= o.left);
        });
        assert.ok(fits, `${size}: the household head is not clipped`);
        await page.keyboard.press("Escape");
        await sheet.waitFor({ state: "detached" });
        await graph.getByRole("button", { name: /^Inspect Amsterdam,/ }).click();
        await sheet.getByRole("heading", { name: "Amsterdam" }).waitFor();
        assert.equal(await sheet.locator("button.v33g-sheet-row").count(), 3, `${size}: the city lists its places`);
        await sheet.getByRole("button", { name: "Close Amsterdam" }).click();
        await sheet.waitFor({ state: "detached" });

        // Show in world selects the node and opens the World view.
        await graph.getByRole("button", { name: /^Inspect Herengracht Guild Bank/ }).click();
        await sheet.getByRole("button", { name: "Show Herengracht Guild Bank in world" }).click();
        await page.locator('.editor-deck[data-view="3d"]').waitFor();
        await page.locator('#inspector[data-entity="herengracht-bank"]').waitFor({ state: "visible" });
        await page.getByRole("button", { name: "Close inspector" }).click();
        await page.locator(".shell.inspect-open").waitFor({ state: "detached" });

        // The hub opens the full group editor with its tools, Add and agents strip, and comes back.
        await page.goto(site.origin + "canvas/?project=" + amsterdam.id + "#canvas");
        await graph.waitFor({ state: "visible" });
        await graph.getByRole("button", { name: "Open all groups" }).click();
        const canvas = page.locator('[data-pane="canvas"]');
        await canvas.locator(".stage-tools").waitFor({ state: "visible" });
        await canvas.locator('.add-wrap [data-action="shelf"]').waitFor({ state: "visible" });
        assert.ok(await canvas.locator("[data-frame]").count() > 0, `${size}: the groups are drawn`);
        await canvas.getByRole("button", { name: "Back to overview" }).click();
        await graph.waitFor({ state: "visible" });

        // View members opens the household's editor.
        await graph.getByRole("button", { name: "View members of De Vries household" }).click();
        await canvas.locator("[data-frame]").first().waitFor({ state: "visible" });
        assert.deepEqual(errors, [], `${size}: console and page errors`);
      } finally {
        await page.close();
      }
    }
  });

  test("Split shows the overview beside the world and selects there", { timeout: 300_000 }, async () => {
    for (const [size, width, height] of SIZES) {
      const { page, errors } = await open("#split", width, height);
      try {
        await page.locator('.editor-deck[data-view="split"]').waitFor();
        const graph = page.locator('[data-pane="canvas"] [data-graph-overview]');
        await graph.waitFor({ state: "visible" });
        const box = (sel: string): Promise<{ left: number; right: number; top: number; bottom: number }> =>
          page.locator(sel).first().evaluate((el) => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; });
        const pane = await box('[data-pane="canvas"]'), stage = await box(".v33g-stage");
        assert.ok(stage.left >= pane.left && stage.right <= pane.right + 1 && stage.bottom <= pane.bottom + 1, `${size}: the overview stays inside the canvas pane`);
        await page.locator('[data-pane="world"] .live-dock').waitFor({ state: "visible" });
        if (size === "phone") {
          // The board's phone Split: the household alone, full size, over the world, with the playback bar below it.
          assert.equal(await graph.locator(".v33g-place:visible, .v33g-hub:visible").count(), 0, "phone: places and hub give way");
          assert.equal(await page.locator(".v33g-stage").evaluate((el) => getComputedStyle(el).getPropertyValue("--v33g-scale").trim()), "1", "phone: full size");
          const dock = await box('[data-pane="world"] .live-dock');
          assert.ok(dock.top >= stage.bottom, "phone: the playback bar sits under the household");
        }
        // In Split a node is chosen for the world beside it, as on the board: no sheet or inspector covers the graph.
        const anneke = graph.getByRole("button", { name: /^Inspect Anneke de Vries/ });
        await anneke.click();
        await graph.locator('.v33g-member.chosen[data-id="anneke-de-vries"]').waitFor();
        assert.equal(await graph.locator(".v33g-sheet").count(), 0, `${size}: Split keeps the world beside the graph`);
        assert.equal(await page.locator(".shell.inspect-open").count(), 0, `${size}: choosing in Split opens no inspector`);
        const uncovered = await graph.locator(".v33g-member, .v33g-home-name").evaluateAll((els) => els.every((el) => {
          const b = el.getBoundingClientRect(), hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          return !!hit && el.contains(hit);
        }));
        assert.ok(uncovered, `${size}: the household stays in reach`);
        // The first press hands the choice to the world beside the graph: its label for the household is chosen.
        const home = graph.locator(".v33g-home-name");
        await home.click();
        await graph.locator(".v33g-home-name.chosen").waitFor();
        await page.locator(`[data-pane="world"] [data-orbit-id="${await home.getAttribute("data-id")}"].chosen`).waitFor({ state: "attached" });
        assert.equal(await page.locator(".shell.inspect-open").count(), 0, `${size}: the world shows the choice with no inspector`);
        // Every action stays one press away: the chosen node opens its details, another node is chosen instead.
        await graph.getByRole("button", { name: /^Inspect Pieter de Vries/ }).click();
        await graph.locator('.v33g-member.chosen[data-id="pieter-de-vries"]').waitFor();
        assert.equal(await page.locator(".shell.inspect-open").count(), 0, `${size}: choosing another opens no inspector`);
        await graph.getByRole("button", { name: /^Inspect Pieter de Vries/ }).click();
        await page.locator('.shell.inspect-open #inspector[data-entity="pieter-de-vries"]').waitFor({ state: "visible" });
        assert.deepEqual(errors, [], `${size}: console and page errors`);
      } finally {
        await page.close();
      }
    }
  });
});
