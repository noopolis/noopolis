// The V33 Build flows on Amsterdam (Design-Board v33 addperson, addpersoncopy, addpersonkind, addpersonprofile,
// addhome, addshop): each step's layout and wording, presets that change the real draft, copy and blank starts, the
// Kind choice saved as the resident's mind, Add keeping the draft and Back from the first step taking it out, the
// Building bar's Home and Shop opening the same flows, phones and tablets showing the flow and the Place sheet,
// WCAG 2.2 AA and zero errors. The old one-card draft panel never shows.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { STORAGE, validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { axeViolations, openBuild, openScene } from "./v33-browser-test-support.ts";

const saved = (page: Page): Promise<Society> =>
  page.evaluate((key: string): Society => JSON.parse(localStorage.getItem(key) ?? "null").societies[0], STORAGE);
const sheet = (page: Page) => page.locator("#inspector[data-v33-flow]");

async function startFlow(page: Page, category: "person" | "home" | "shop"): Promise<void> {
  await openBuild(page);
  await page.locator(`.v33-tool-dock-build [data-build-category="${category}"]`).click();
  await sheet(page).waitFor({ state: "visible" });
}

async function stepOf(page: Page): Promise<{ title: string; sub: string; current: string; steps: string[] }> {
  const flow = sheet(page);
  return {
    title: (await flow.locator("h2").innerText()).trim(),
    sub: (await flow.locator(".ds-panel-titles p").innerText()).trim(),
    current: (await flow.locator('.v33-steps [aria-current="step"]').innerText()).replace(/\s+/g, " ").trim(),
    steps: (await flow.locator(".v33-steps button").allInnerTexts()).map((text) => text.replace(/\s+/g, " ").trim()),
  };
}

describe.skipIf(!driver)("V33 Build flows: New resident, New home and New shop", () => {
  let browser: Browser;
  let site: StaticSite;
  const amsterdam = validateSociety(registryDocument("society/amsterdam"));

  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  test("New resident: presets, kind and profile save a real resident; a copy or blank start can be backed out", { timeout: 240_000 }, async () => {
    const { page, errors } = await openScene(browser, site.origin, amsterdam);
    try {
      const before = amsterdam.people.length;
      await startFlow(page, "person");
      const flow = sheet(page);
      assert.deepEqual(await stepOf(page), { title: "New resident", sub: "Step 1 of 3 · Choose how to start", current: "1 Start", steps: ["1 Start", "2 Kind", "3 Configure"] });
      const box = await flow.boundingBox();
      assert.ok(box && Math.abs(box.width - 424) <= 1 && box.height > 440 && box.height < 620, "the flow is a 424px sheet sized to its content");
      assert.equal(await flow.locator(".agent-step, .draft-foot, .draft-hint").count(), 0, "the old draft card is gone");
      const presets = await flow.locator(".v33-preset-card b").allInnerTexts();
      assert.ok(presets.includes("Retiree") && presets.every((name) => ["Baker", "Nurse", "Student", "Retiree"].includes(name)), presets.join());
      // Every preset shows a design picture, loaded and framed as the design frames it.
      for (const art of await flow.locator(".v33-preset-art").evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundImage)))
        assert.match(art, /build-(home-de-vries|third|walk|pivot)[-\w]*\.webp/);
      assert.match(await flow.locator(".v33-flow-label").nth(1).innerText(), new RegExp("Or copy or start blank\\s+" + before + " residents"));
      assert.deepEqual(await axeViolations(page, "#inspector"), [], "Start step AA");

      // Retiree: no workplace; Kind: an LLM agent; Configure: the profile fields, a typed job, then Add resident.
      await flow.locator(".v33-preset-card", { hasText: "Retiree" }).click();
      assert.equal((await stepOf(page)).sub, "Step 2 of 3 · How they think");
      assert.match(await flow.locator(".v33-picked small").innerText(), /^Retiree preset · /);
      await flow.locator('[data-kind="llm"]').click();
      await flow.locator('[data-kind="llm"][aria-pressed="true"]').waitFor();
      assert.equal(await flow.locator(".v33-picked .v33-kind-pill").innerText(), "LLM agent");
      assert.deepEqual(await axeViolations(page, "#inspector"), [], "Kind step AA");
      await flow.locator("[data-flow-cta]").click();
      assert.deepEqual([(await stepOf(page)).sub, (await stepOf(page)).current], ["Step 3 of 3 · LLM agent", "3 Configure"]);
      const name = await flow.getByLabel("Name", { exact: true }).inputValue();
      await flow.getByLabel("Job", { exact: true }).fill("Night baker");
      await flow.getByLabel("Job", { exact: true }).blur();
      assert.deepEqual(await axeViolations(page, "#inspector"), [], "Configure step AA");
      // The full sidebar: six sections, each the resident's own editor on the draft, with Add resident kept below.
      const tabs = flow.getByRole("tablist", { name: "Resident sections" });
      assert.deepEqual(await tabs.getByRole("tab").allInnerTexts(), ["Profile", "Mind", "Memory", "Routine", "Ties", "Look"]);
      for (const [tab, mark] of [["Mind", '[data-resident-tab="mind"]'], ["Routine", '[data-resident-tab="routine"]'], ["Look", '[data-resident-tab="look"]']] as const) {
        await tabs.getByRole("tab", { name: tab }).click();
        await flow.locator(mark + " .ds-panel-body").first().waitFor({ state: "visible" });
        assert.equal(await tabs.getByRole("tab", { name: tab }).getAttribute("aria-selected"), "true");
        await flow.getByRole("button", { name: "Add resident" }).waitFor({ state: "visible" });
      }
      assert.deepEqual(await axeViolations(page, "#inspector"), [], "Configure Look tab AA");
      await tabs.getByRole("tab", { name: "Profile" }).click();
      assert.equal(await flow.getByLabel("Job", { exact: true }).inputValue(), "Night baker");
      await flow.getByRole("button", { name: "Add resident" }).click();
      await page.locator('#inspector[data-v33-sheet="person"]').waitFor({ state: "visible" });
      await page.waitForFunction(([key, count]) => JSON.parse(localStorage.getItem(String(key)) ?? "null")?.societies?.[0]?.people?.length === count,
        [STORAGE, before + 1] as const);
      const added = (await saved(page)).people.find((p) => p.name === name);
      assert.ok(added, "the new resident is saved");
      assert.deepEqual([added.role, added.work, added.mind?.body], ["Night baker", null, "llm"]);

      // Copy existing: a searchable list; the pick fills the draft and Back walks the steps back out to nothing.
      await startFlow(page, "person");
      await flow.locator('[data-flow-start="copy"]').click();
      assert.equal((await stepOf(page)).sub, "Step 1 of 3 · Copy an existing resident");
      await flow.getByRole("searchbox", { name: "Search residents" }).fill("Anneke");
      await flow.locator("[data-copy-from]").first().click();
      assert.match(await flow.locator(".v33-picked small").innerText(), /^Copied resident · /);
      await flow.getByRole("button", { name: "Back", exact: true }).click();
      await flow.locator("[data-copy-from]").first().waitFor();
      await flow.getByRole("button", { name: "Back", exact: true }).click();
      await flow.getByRole("button", { name: "Cancel new resident" }).click();
      await sheet(page).waitFor({ state: "detached" });
      await page.waitForFunction(([key, count]) => JSON.parse(localStorage.getItem(String(key)) ?? "null")?.societies?.[0]?.people?.length === count,
        [STORAGE, before + 1] as const);
      assert.deepEqual(errors, [], "zero console and page errors");
    } finally {
      await page.close();
    }
  });

  test("New home and New shop: presets set the household size and the shop kind; the Building bar opens the same flows", { timeout: 240_000 }, async () => {
    const { page, errors } = await openScene(browser, site.origin, amsterdam);
    try {
      const teams = amsterdam.teams.length;
      await startFlow(page, "home");
      const flow = sheet(page);
      assert.deepEqual(await stepOf(page), { title: "New home", sub: "Step 1 of 2 · Choose a home type", current: "1 Home type", steps: ["1 Home type", "2 Configure"] });
      assert.deepEqual(await flow.locator(".v33-preset-card b").allInnerTexts(), ["Canal house", "Courtyard flat", "Row house", "Studio loft"]);
      assert.deepEqual(await axeViolations(page, "#inspector"), [], "Home type step AA");
      await flow.locator(".v33-preset-card", { hasText: "Canal house" }).click();
      assert.equal((await stepOf(page)).current, "2 Configure");
      assert.equal(await flow.locator('[role="group"][aria-label="New people"] output').innerText(), "4");
      assert.equal(await flow.getByRole("radiogroup", { name: "Group type" }).count(), 0, "the flow chose the type");
      await flow.getByRole("button", { name: "Add home" }).click();
      await sheet(page).waitFor({ state: "detached" });
      await page.waitForFunction(([key, count]) => JSON.parse(localStorage.getItem(String(key)) ?? "null")?.societies?.[0]?.teams?.length === count,
        [STORAGE, teams + 1] as const);
      const home = (await saved(page)).teams.at(-1);
      assert.equal(home?.groupType, "Household");
      assert.equal((await saved(page)).people.filter((p) => home && p.teamIds.includes(home.id)).length, 4);

      // The Building bar shows over Government; its Shop tab swaps the Civic sheet for the New shop flow.
      await openBuild(page);
      await page.locator('.v33-tool-dock-build [data-build-category="government"]').click();
      await page.locator(".government-panel").waitFor({ state: "visible" });
      await page.locator('.v33-building-bar [data-build-category="shop"]').click();
      await sheet(page).waitFor({ state: "visible" });
      await page.locator(".government-panel").waitFor({ state: "detached" });
      assert.deepEqual((await stepOf(page)).title, "New shop");
      assert.deepEqual(await flow.locator(".v33-preset-copy b").allInnerTexts(), ["Shop", "Bakery", "Workshop", "Cafe"]);
      assert.deepEqual(await flow.locator(".v33-preset-art em").allInnerTexts(), ["2 staff", "2 staff", "3 staff", "3 staff"]);
      await flow.locator(".v33-preset-card", { hasText: "Bakery" }).click();
      await flow.getByRole("button", { name: "Add shop" }).click();
      await sheet(page).waitFor({ state: "detached" });
      // The staff may get homes of their own, so the shop is found by its kind, not by the count of groups.
      const after = await saved(page);
      const shop = after.teams.find((team) => team.buildingUse === "bakery" && !amsterdam.teams.some((old) => old.id === team.id));
      assert.equal(shop?.groupType, "Organization");
      assert.equal(after.people.filter((p) => shop && p.teamIds.includes(shop.id)).length, 2, "a bakery starts with 2 staff");
      assert.deepEqual(errors, [], "zero console and page errors");
    } finally {
      await page.close();
    }
  });

  test("Tablet and phone show the New resident flow and a place's sheet inside the window", { timeout: 240_000 }, async () => {
    for (const [width, height] of [[834, 1194], [390, 844]] as const) {
      const { page, errors } = await openScene(browser, site.origin, amsterdam, width, height);
      try {
        await startFlow(page, "person");
        const flow = await sheet(page).boundingBox();
        assert.ok(flow && flow.x >= 0 && flow.y >= 0 && flow.x + flow.width <= width && flow.y + flow.height <= height, `${width}: flow inside the window`);
        assert.deepEqual(await axeViolations(page, "#inspector"), [], `${width}: flow AA`);
        await sheet(page).getByRole("button", { name: "Cancel new resident" }).click();
        await sheet(page).waitFor({ state: "detached" });
        await page.locator(".shell.show-mobile-inspector").waitFor({ state: "detached" });
        // A place found in Find opens its Place sheet, not only its interior.
        await page.locator('[data-v33-tool="find"]').click();
        const find = page.locator(".v33-tool-dock-find");
        await find.getByRole("button", { name: "Places" }).click();
        await find.getByRole("searchbox").fill("Oude Kerk");
        await find.locator(".v33-dock-row:not([data-action='follow-agent'])", { hasText: "Oude Kerk" }).first().click();
        const place = page.locator('#inspector[data-v33-sheet="place"]');
        await place.waitFor({ state: "visible" });
        const placeBox = await place.boundingBox();
        assert.ok(placeBox && placeBox.y + placeBox.height <= height && placeBox.x + placeBox.width <= width, `${width}: place sheet inside the window`);
        await place.locator('[data-v33-place-nav="settings"]').waitFor({ state: "visible" });
        assert.deepEqual(errors, [], `${width}: zero console and page errors`);
      } finally {
        await page.close();
      }
    }
  });
});
