// Verifies V33 Slice 2: Person docked sheet, Configure 8-tile sub-sheet navigation & persistence,
// Place/Building & Civic docked sheets, Phone World ergonomics (390x844), WCAG 2.2 AA (dark & light), and 0 errors.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, STORAGE, validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const axeSource = readFile(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

interface Box { x: number; y: number; w: number; h: number; r: number; b: number }
interface Violation { id: string; impact: string; nodes: string[] }
interface AxeResult { violations: { id: string; impact: string | null; nodes: { target: unknown[] }[] }[] }
interface Axe { run(context: object, options: object): Promise<AxeResult> }

function overlaps(a: Box, b: Box, tolerance = 1): boolean {
  return a.x < b.r - tolerance && a.r > b.x + tolerance && a.y < b.b - tolerance && a.b > b.y + tolerance;
}

async function boxOf(page: Page, selector: string): Promise<Box | null> {
  return page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom };
  });
}

async function settle(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function axeViolations(page: Page): Promise<Violation[]> {
  await settle(page);
  const loaded = await page.evaluate(() => Boolean((window as Window & { axe?: Axe }).axe));
  if (!loaded) await page.addScriptTag({ content: await axeSource });
  return page.evaluate(async (): Promise<Violation[]> => {
    const axe = (window as Window & { axe?: Axe }).axe;
    if (!axe) throw Error("axe-core did not load");
    const result = await axe.run(
      { exclude: [[".port"]] },
      { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } },
    );
    return result.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => ({ id: v.id, impact: v.impact ?? "", nodes: v.nodes.map((n) => n.target.join(" ")) }));
  });
}

async function openScene(
  browser: Browser,
  origin: string,
  society: Society,
  width: number,
  height: number,
): Promise<{ page: Page; errors: string[] }> {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push("console.error: " + msg.text());
  });
  await openWithWorkspace(
    page,
    `${origin}canvas/?project=${society.id}#world`,
    { ...emptyWorkspace(), active: society.id, societies: [society] },
  );
  await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 60_000 });
  await settle(page);
  return { page, errors };
}

async function selectPersonViaFind(page: Page, query: string, name: string): Promise<void> {
  await page.locator('[data-v33-tool="find"]').click();
  const dock = page.locator(".v33-tool-dock-find");
  await dock.waitFor({ state: "visible" });
  await dock.getByLabel("Search people or places").fill(query);
  await dock.getByRole("button", { name: new RegExp(name) }).first().click();
  await page.locator('#inspector[data-v33-sheet="person"]').waitFor({ state: "visible" });
  await settle(page);
}

describe.skipIf(!driver)("V33 Slice 2 Person, Place, Civic docked sheets and Phone ergonomics", () => {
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

  test("Person sheet, Configure 8-tile flow, live edits, Place sheet, Civic sheet, and dark/light WCAG AA on Amsterdam", { timeout: 180_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    const { page, errors } = await openScene(browser, site.origin, amsterdam, 1440, 900);
    try {
      await selectPersonViaFind(page, "Anneke", "Anneke de Vries");
      const inspector = page.locator("#inspector");
      assert.equal(await inspector.getAttribute("data-v33-view"), "overview");

      // V33 today.jpg: a 424px sheet as tall as its content, the title row holds only Follow and Close, then the
      // pulse, six tiles, Configure and the Key decision and What if links.
      await inspector.locator(".v33-pulse").waitFor({ state: "visible" });
      const frame = await inspector.evaluate((el) => {
        const r = el.getBoundingClientRect(), head = el.querySelector(".v33-sheet-head")!.getBoundingClientRect();
        const tiles = [...el.querySelectorAll("[data-v33-tile]")].map((t) => t.getBoundingClientRect());
        return { x: r.x, right: innerWidth - r.right, w: r.width, h: r.height, head: head.height, tiles: tiles.map((t) => [t.width, t.height]) };
      });
      assert.ok(Math.abs(frame.w - 424) <= 1 && Math.abs(frame.right - 16) <= 1, `424px sheet 16px from the edge (${frame.w}, ${frame.right})`);
      assert.ok(frame.h > 440 && frame.h < 560, `sheet as tall as its content (${frame.h})`);
      assert.ok(Math.abs(frame.head - 61) <= 2, `60px title row (${frame.head})`);
      for (const [w, h] of frame.tiles) assert.ok(Math.abs((w ?? 0) - 196) <= 2 && Math.abs((h ?? 0) - 57) <= 1, `tile ${w}x${h}`);
      const actions = await inspector.locator(".v33-sheet-head .ds-panel-actions button").evaluateAll((els) => els.map((b) => b.getAttribute("aria-label") ?? ""));
      assert.equal(actions.length, 2, "only Follow and Close: " + actions.join(", "));
      assert.match(actions[0] ?? "", /^(Follow|Stop following) Anneke de Vries$/);
      assert.equal(actions[1], "Close inspector");
      assert.deepEqual(await inspector.locator("[data-v33-tile]").evaluateAll((els) => els.map((el) => el.getAttribute("data-v33-tile"))),
        ["mind", "phone", "needs", "wallet", "today", "live"]);
      assert.deepEqual(await inspector.locator(".v33-links button").allInnerTexts(), ["Key decision ›", "What if ›"]);
      // The old overview stack is gone: no portrait, FPV, Inside, star, place rows or Routine and Decision model links.
      assert.equal(await inspector.locator(".v33-sheet-head .portrait, .v33-sheet-head .v33-fpv-btn, .v33-sheet-head .starred, .v33-sheet-head .inside-enter, .v33-group-links, .v33-link-row").count(), 0);
      assert.match(await inspector.locator(".v33-sheet-head p").innerText(), /^[^·]+ · (At work|At home|On the move|.+)$/);
      // Follow toggles, Key decision opens the mind and What if opens a branch at her workplace.
      const follow = inspector.locator(".v33-sheet-head .inspect-follow-btn");
      const following = await follow.getAttribute("aria-pressed");
      await follow.click();
      await inspector.locator(`.v33-sheet-head .inspect-follow-btn[aria-pressed="${following === "true" ? "false" : "true"}"]`).waitFor();
      await inspector.locator('[data-v33-person-nav="decision"]').click();
      assert.equal(await inspector.getAttribute("data-v33-view"), "decision");
      await inspector.locator(".v33-sheet-back").click();
      // What if opens the branch setup for her workplace in the sheet, with no result before a run, and Back returns.
      await inspector.locator('[data-v33-person-nav="what-if"]').click();
      await page.locator('#inspector[data-v33-view="whatif"] [data-v33-branch="moment"]').waitFor();
      assert.equal(await inspector.locator('[data-v33-branch="headline"]').count(), 0, "no result before a run");
      assert.equal(await page.getByRole("region", { name: "Expanded timeline" }).count(), 0, "What if is no timeline detour");
      await inspector.locator(".v33-sheet-back").click();
      await page.locator('#inspector[data-v33-view="overview"]').waitFor();
      // First-person view moved to Live activity, saving to the library to Configure.
      await inspector.locator('[data-v33-tile="live"]').click();
      await inspector.locator(".v33-sheet-head .v33-fpv-btn").waitFor({ state: "visible" });
      await inspector.locator(".v33-sheet-back").click();
      assert.deepEqual(await axeViolations(page), [], "Amsterdam Person sheet dark AA");

      // Open Needs and Back to overview.
      await inspector.locator('[data-v33-tile="needs"]').click();
      assert.equal(await inspector.getAttribute("data-v33-view"), "needs");
      await inspector.locator(".pov-needs-bars").waitFor({ state: "visible" });
      await inspector.locator(".v33-sheet-back").click();
      assert.equal(await inspector.getAttribute("data-v33-view"), "overview");

      // Open Configure hub -> verify all 8 tiles -> edit Identity -> promote Decision model to AI -> Review profile.
      await inspector.locator('[data-v33-person-nav="configure"]').click();
      assert.equal(await inspector.getAttribute("data-v33-view"), "configure");
      await inspector.locator('.v33-sheet-head [data-action="save-agent"]').waitFor({ state: "visible" });
      for (const cfg of ["identity", "personality", "routine", "memory", "tools", "relationships", "appearance", "model"]) {
        await inspector.locator(`[data-v33-config-tile="${cfg}"]`).waitFor({ state: "visible" });
      }
      assert.deepEqual(await axeViolations(page), [], "Configure hub dark AA");

      // Edit Job inside Identity and verify persistence.
      await inspector.locator('[data-v33-config-tile="identity"]').click();
      assert.equal(await inspector.getAttribute("data-v33-view"), "cfg-identity");
      const jobField = inspector.getByLabel("Job", { exact: true });
      await jobField.fill("Senior Nurse");
      await jobField.blur();
      await inspector.locator(".v33-sheet-back").click();
      assert.equal(await inspector.getAttribute("data-v33-view"), "configure");

      // Promote Decision model from Mechanical to AI model and verify persistence.
      await inspector.locator('[data-v33-config-tile="model"]').click();
      assert.equal(await inspector.getAttribute("data-v33-view"), "cfg-model");
      await inspector.getByRole("tab", { name: /AI model|LLM agent/ }).click();
      await page.waitForFunction(
        (key: string) => {
          const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { societies?: Society[] } | null;
          const person = saved?.societies?.[0]?.people.find((p) => p.name === "Anneke de Vries");
          return person?.role === "Senior Nurse" && person?.mind?.body === "llm";
        },
        STORAGE,
      );
      await inspector.locator(".v33-sheet-back").click();
      assert.equal(await inspector.getAttribute("data-v33-view"), "configure");

      // Review profile summary and return to Anneke.
      await inspector.locator('[data-v33-person-nav="preview"]').click();
      assert.equal(await inspector.getAttribute("data-v33-view"), "cfg-preview");
      await inspector.locator('[data-v33-person-nav="overview"]').click();
      assert.equal(await inspector.getAttribute("data-v33-view"), "overview");

      // Open a Place via Project outline: the V33 Place sheet is a picture and three rows, no tab strip.
      await page.locator(".v33-project-trigger").click();
      await page.getByRole("menuitem", { name: /^Project outline/ }).click();
      const outline = page.getByRole("complementary", { name: "Project outline" });
      await outline.waitFor({ state: "visible" });
      await outline.locator('[data-section="organization"]').getByRole("button", { name: /^Oude Kerk/ }).first().click();
      await page.locator('#inspector[data-v33-sheet="place"]').waitFor({ state: "visible" });
      assert.equal(await inspector.getAttribute("data-v33-view"), "hub");
      await inspector.locator(".v33-place-photo").waitFor({ state: "visible" });
      assert.deepEqual(await inspector.locator("[data-v33-place-nav]").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-v33-place-nav"))), ["chat", "settings", "visits", "what-if"], "any place that is not a home compares staff and rules in its What if");
      assert.equal(await inspector.locator('[data-v33-place-nav="what-if"] small').innerText(), "Staff, rules: compare one change");
      assert.equal(await inspector.locator('[role="tablist"], .v33-place-hero, .v33-resident-strip').count(), 0, "hub keeps the old tab stack out");
      const placeBox = await inspector.boundingBox();
      assert.ok(placeBox && Math.abs(placeBox.width - 424) <= 1, "Place sheet is 424 wide");
      assert.deepEqual(await axeViolations(page), [], "Place sheet dark AA");
      // Settings opens the place's sections with a way back; Visitor history opens the recorded entries.
      await inspector.locator('[data-v33-place-nav="settings"]').click();
      await inspector.locator('[role="tablist"]').waitFor({ state: "visible" });
      await inspector.getByRole("button", { name: /^Back to Oude Kerk/ }).click();
      await inspector.locator(".v33-place-photo").waitFor({ state: "visible" });
      await inspector.locator('[data-v33-place-nav="visits"]').click();
      await page.waitForFunction(() => document.querySelector("#inspector")?.getAttribute("data-v33-view") === "visits");
      assert.equal((await inspector.locator("h2").innerText()).trim(), "Visitor history");
      await inspector.locator(".v33-visits[data-v33-visits]").waitFor();
      await inspector.getByRole("button", { name: /^Back to Oude Kerk/ }).click();
      await inspector.locator(".v33-place-photo").waitFor({ state: "visible" });

      // Build > Government opens the V33 Civic hub: four models, two rows and the constitution button, no editor stack.
      await page.locator('[data-v33-tool="build"]').click();
      await page.locator('.v33-tool-dock-build [data-build-category="government"]').click();
      const civic = page.locator('.government-panel[data-v33-sheet="civic"]');
      await civic.waitFor({ state: "visible" });
      assert.equal(await civic.getAttribute("data-v33-view"), "hub");
      assert.equal((await civic.locator("h2").innerText()).trim(), "Change government model");
      assert.match(await civic.locator(".ds-panel-titles p").innerText(), /^(Government active|Ready to seat) · Stadhuis/);
      assert.deepEqual(await civic.locator("[data-civic-model] b").allInnerTexts(), ["Monarchy", "Venetian republic", "Direct democracy", "Representative"]);
      assert.equal(await civic.locator('[data-civic-model][aria-disabled="true"]').count(), 4, "models the city cannot run yet say so");
      assert.deepEqual(await civic.locator("[data-civic-nav] b").allInnerTexts(), ["Mayor and council set laws", "Separate powers"]);
      assert.equal(await civic.locator(".v33-chain, .v33-spec-list, .civic-rules, details").count(), 0, "the hub keeps the editor stack out");
      const civicBox = await civic.boundingBox();
      assert.ok(civicBox && Math.abs(civicBox.width - 424) <= 1 && civicBox.height > 300 && civicBox.height < 460, "Civic hub is 424 wide with its own height");
      assert.deepEqual(await axeViolations(page), [], "Civic sheet dark AA");
      // Each row opens the real editors, with a way back to the hub.
      await civic.getByRole("button", { name: /^Compose a constitution/ }).click();
      await civic.getByRole("list", { name: "Rulebook" }).waitFor({ state: "attached" });
      assert.equal(await civic.getAttribute("data-v33-view"), "rules");
      await civic.locator(".v33-chain").waitFor({ state: "visible" });
      await civic.getByRole("button", { name: "Back to Change government model" }).click();
      await civic.locator('[data-civic-nav="roles"]').click();
      await civic.locator(".v33-civic-roles[open]").waitFor({ state: "visible" });
      await civic.getByRole("button", { name: "Back to Change government model" }).click();
      await civic.locator('[data-civic-nav="seat"]').click();
      assert.equal(await civic.getAttribute("data-v33-view"), "seat");
      await civic.getByRole("button", { name: "Back to Change government model" }).click();

      // Light mode accessibility check on Civic sheet and Person sheet. The Building bar stands in for the tools
      // while Government is open; Done brings the tools back.
      await page.evaluate(() => {
        document.documentElement.dataset["theme"] = "light";
      });
      assert.deepEqual(await axeViolations(page), [], "Civic sheet light AA");
      await page.locator(".v33-building-bar .v33-build-done").click();
      await civic.waitFor({ state: "detached" });
      await selectPersonViaFind(page, "Anneke", "Anneke de Vries");
      assert.deepEqual(await axeViolations(page), [], "Person sheet light AA");

      assert.deepEqual(errors, [], "Amsterdam Slice 2 had zero console/page errors");
    } finally {
      await page.close();
    }
  });

  test("Phone ergonomics (390x844) keeps 3D world unobstructed, HUD collapsible, and sheets bottom-docked without overlap", { timeout: 180_000 }, async () => {
    const amsterdam = validateSociety(registryDocument("society/amsterdam"));
    const almagro = validateSociety(registryDocument("society/scene-covid-couple"));

    for (const [label, society, personQuery, personName, minWorldGap] of [
      ["Amsterdam", amsterdam, "Anneke", "Anneke de Vries", 350],
      ["Almagro", almagro, "Mara", "Mara", 310],
    ] as const) {
      const { page, errors } = await openScene(browser, site.origin, society, 390, 844);
      try {
        // The V33 World frame shows no world card at rest; an open interior keeps its HUD clear of the tools and bar.
        const tools = await boxOf(page, ".v33-tools-bar");
        const hud = await page.locator(".world-hud").isVisible() ? await boxOf(page, ".world-hud") : null;
        const liveStrip = await boxOf(page, ".live-strip");
        const mapDock = await boxOf(page, ".map-dock");
        assert.ok(tools && liveStrip && mapDock, `${label}: phone chrome visible`);
        if (hud) {
          assert.equal(overlaps(tools, hud), false, `${label}: tools vs hud`);
          assert.equal(overlaps(hud, liveStrip), false, `${label}: hud vs liveStrip`);
        }
        assert.equal(overlaps(liveStrip, mapDock), false, `${label}: liveStrip vs mapDock`);

        // Uncluttered 3D world between the chrome above and the playback bar.
        const openWorldGap = liveStrip.y - (hud?.b ?? tools.b);
        assert.ok(openWorldGap >= minWorldGap, `${label}: phone open 3D world gap ${Math.round(openWorldGap)}px >= ${minWorldGap}px`);

        // Opening a person renders a V33 bottom sheet ABOVE the tools bar (no header overlap) with sky/world visible above.
        await selectPersonViaFind(page, personQuery, personName);
        const sheet = await boxOf(page, '#inspector[data-v33-sheet="person"]');
        assert.ok(sheet && sheet.h >= 300, `${label}: bottom sheet body rendered at full height (${sheet?.h ?? 0}px)`);
        await page.locator("#inspector .v33-pulse").waitFor({ state: "visible" });
        await page.locator('#inspector [data-v33-tile="mind"]').waitFor({ state: "visible" });
        assert.ok(sheet.y >= tools.b + 40, `${label}: sheet leaves world visible above (${Math.round(sheet.y)} vs tools ${Math.round(tools.b)})`);
        assert.equal(overlaps(tools, sheet), false, `${label}: tools bar never overlaps phone sheet header`);
        assert.deepEqual(await axeViolations(page), [], `${label}: phone sheet passes axe AA`);

        assert.deepEqual(errors, [], `${label}: phone run had zero console/page errors`);
      } finally {
        await page.close();
      }
    }
  });
});
