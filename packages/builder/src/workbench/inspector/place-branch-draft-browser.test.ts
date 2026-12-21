// What if setup across reloads, resets and project removal (Design-Board v33 whatifarm): the chosen change, window,
// pairs and saved moment come back after a reload; a dismissed reset keeps a saved moment usable and a real one blocks
// it; deleting a project drops its What if storage and keeps another's, and a cancelled delete keeps both. Cancel while
// the run's money is read starts no arm, and rain in B shows as the first change. NOOPOLIS_WHATIF_SHOTS=<folder>
// captures each step at four sizes.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { axeViolations, openScene } from "../world-pane/v33-browser-test-support.ts";
import { fastest, liveTick, openWhatIf, playPast, resetSession, savedState, shoot as shootAt, step } from "./place-branch-test-support.ts";

const shots = process.env["NOOPOLIS_WHATIF_SHOTS"];
const shoot = (page: Page, name: string, facts: Record<string, unknown>): Promise<void> => shootAt(shots, axeViolations, page, name, facts);
const whatIfKeys = (page: Page): Promise<Record<string, string>> => page.evaluate(() =>
  Object.fromEntries(Object.keys(localStorage).filter((key) => key.startsWith("noopolis.whatif.")).sort().map((key) => [key, localStorage.getItem(key) ?? ""])));
const pressed = (page: Page, group: string, name: string): Promise<string | null> =>
  page.locator("#inspector").getByRole("group", { name: group }).getByRole("button", { name, exact: true }).getAttribute("aria-pressed");

describe.skipIf(!driver)("V33 place What if setup", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    if (shots) await mkdir(shots, { recursive: true });
    return async () => {
      await browser.close();
      await site.close();
    };
  });

  test("the setup and its saved moment survive a reload; a dismissed reset keeps the moment, a real one blocks it", { timeout: 600_000 }, async () => {
    const base = validateSociety(registryDocument("society/scene-brewed-awakening"));
    const { page, errors } = await openScene(browser, site.origin, base);
    const facts: Record<string, unknown> = {};
    try {
      await fastest(page);
      const saved = await playPast(page, 60);
      await openWhatIf(page);
      const sheet = page.locator("#inspector");
      await sheet.locator('[data-v33-branch-moment="save"]:not([disabled])').click();
      const row = sheet.locator(`[data-v33-branch-saved="${saved}"]`);
      await row.locator("button").first().click();
      await sheet.locator('[data-v33-branch="moment"] b', { hasText: new RegExp("^Saved · \\d\\d:\\d\\d · tick " + saved + "$") }).waitFor();
      await step(page, "arms");
      await sheet.locator('[data-v33-branch-kind="message"]').click();
      await sheet.locator('[data-v33-branch="channel"]').getByRole("button", { name: "Building chat" }).click();
      const building = sheet.locator('[data-v33-branch="building"]');
      const chosen = await building.locator("option").last().getAttribute("value");
      await building.selectOption(chosen ?? "");
      await sheet.locator('[data-v33-branch="delay"]').getByRole("button", { name: "After 15 min" }).click();
      const change = await sheet.locator('[data-v33-branch="change"]').innerText();
      await step(page, "measure");
      await sheet.getByRole("group", { name: "Compare for" }).getByRole("button", { name: "1 day" }).click();
      await sheet.getByRole("group", { name: "Pairs of runs" }).getByRole("button", { name: "20 pairs" }).click();
      const plan = await sheet.locator('[data-v33-branch="cost-plan"]').innerText();
      assert.match(plan, /^Runs 41 replays of this run.*A window ends with the run's session.*Cancel stops it and shows nothing\.$/, "the day and 20 pairs say what they cost");
      Object.assign(facts, { saved, change, plan, draft: await whatIfKeys(page) });
      await shoot(page, "draft-before-reload", facts);

      await page.reload();
      await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
      await openWhatIf(page);
      await sheet.locator('[data-v33-branch-step="measure"][aria-current="step"]').waitFor();
      assert.equal(await pressed(page, "Compare for", "1 day"), "true", "the window came back");
      assert.equal(await pressed(page, "Pairs of runs", "20 pairs"), "true", "the pairs came back");
      await step(page, "arms");
      assert.equal(await sheet.locator('[data-v33-branch-kind="message"]').getAttribute("aria-pressed"), "true", "the change came back");
      assert.equal(await sheet.locator('[data-v33-branch="channel"]').getByRole("button", { name: "Building chat" }).getAttribute("aria-pressed"), "true");
      assert.equal(await building.inputValue(), chosen, "the building came back");
      assert.equal(await sheet.locator('[data-v33-branch="change"]').innerText(), change, "the same change, word for word");
      await step(page, "moment");
      await sheet.locator('[data-v33-branch="moment"] b', { hasText: new RegExp("^Saved · \\d\\d:\\d\\d · tick " + saved + "$") }).waitFor();
      await shoot(page, "draft-after-reload", facts);

      // A dismissed reset changes nothing; a real one starts another run, so the saved moment is no longer its own.
      await playPast(page, saved + 5);
      await resetSession(page, "Cancel");
      await row.locator("button:not([disabled])").first().waitFor();
      assert.equal(await row.getAttribute("data-blocked"), "false", "a dismissed reset keeps the moment usable");
      const moments = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("noopolis.whatif.moments.v1.")).map((key) => localStorage.getItem(key)));
      await resetSession(page, "Reset session");
      await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) === 0, null, { timeout: 60_000, polling: 100 });
      await playPast(page, 3);
      await openWhatIf(page);
      await step(page, "moment");
      await sheet.locator(`[data-v33-branch-saved="${saved}"][data-blocked="true"]`).waitFor();
      assert.equal(await row.getAttribute("data-blocked"), "true", "a reset run cannot branch from the old run's moment");
      assert.equal(await row.locator("button").first().isDisabled(), true);
      await sheet.locator('[data-v33-branch="moment"] b', { hasText: /^Now · / }).waitFor();
      Object.assign(facts, { blockedRow: await row.innerText(), momentAfterReset: await sheet.locator('[data-v33-branch="moment"] b').innerText() });
      assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("noopolis.whatif.moments.v1.")).map((key) => localStorage.getItem(key))), moments, "the old run's moment stays saved, only blocked");
      await shoot(page, "reset-blocked", facts);
      assert.deepEqual(errors, [], "zero console and page errors");
    } finally {
      if (shots) await writeFile(`${shots}/draft-facts.json`, JSON.stringify({ ...facts, errors }, null, 2));
      await page.close();
    }
  });

  test("deleting a project drops its What if moments and drafts, keeps another project's, and a cancelled delete keeps both", { timeout: 120_000 }, async () => {
    const cafe = validateSociety(registryDocument("society/scene-brewed-awakening"));
    const other = validateSociety({ ...cafe, id: cafe.id + "-copy", name: "Second café" });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push("pageerror: " + err.message));
    const seeded = Object.fromEntries([cafe.id, other.id].flatMap((id) => [
      ["noopolis.whatif.moments.v1." + id, "[]"], ["noopolis.whatif.draft.v1." + id + "/brewed-awakening", "{}"]]));
    try {
      await openWithWorkspace(page, site.origin, { ...emptyWorkspace(), active: other.id, societies: [other, cafe] }, {}, seeded);
      await page.getByRole("button", { name: "View all ›" }).click();
      const library = page.getByRole("region", { name: "All simulations" });
      const remove = async (choice: "cancel" | "delete"): Promise<void> => {
        await library.getByRole("button", { name: "Delete " + cafe.name, exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "Delete “" + cafe.name + "”?" });
        await dialog.getByRole("button", choice === "cancel" ? { name: "Cancel", exact: true } : { name: /^Delete \w+$/ }).click();
        await dialog.waitFor({ state: "hidden" });
      };
      await remove("cancel");
      assert.deepEqual(await whatIfKeys(page), seeded, "a cancelled delete keeps every key");
      await remove("delete");
      await library.getByRole("button", { name: "Delete " + cafe.name, exact: true }).waitFor({ state: "detached" });
      const kept = Object.fromEntries(Object.entries(seeded).filter(([key]) => key.includes(other.id)));
      assert.deepEqual(await whatIfKeys(page), kept, "only the deleted project's What if storage goes");
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });

  test("Cancel while the run's money is read starts no arm, and rain in B reads as the first change", { timeout: 600_000 }, async () => {
    const base = validateSociety(registryDocument("society/scene-brewed-awakening"));
    // Holds the mind worker's money replies while asked, and counts the What if arm workers the page starts.
    const hold = (page: Page): Promise<unknown> => page.addInitScript(() => {
      const scope = window as Window & { holdMoney?: boolean; held?: (() => void)[]; armWorkers?: number };
      scope.held = []; scope.armWorkers = 0;
      const Base = window.Worker;
      window.Worker = class extends Base {
        constructor(url: string | URL, options?: WorkerOptions) {
          super(url, options);
          if (options?.name?.startsWith("Noopolis What if arm")) scope.armWorkers = (scope.armWorkers ?? 0) + 1;
          const post = this.postMessage.bind(this);
          this.postMessage = ((message: unknown, ...rest: [StructuredSerializeOptions?]) => {
            const asked = !!message && typeof message === "object" && (message as { op?: unknown }).op === "money";
            if (asked && scope.holdMoney) scope.held?.push(() => post(message, ...rest));
            else post(message, ...rest);
          }) as Worker["postMessage"];
        }
      };
    });
    const { page, errors } = await openScene(browser, site.origin, base, 1440, 900, hold);
    const facts: Record<string, unknown> = {};
    try {
      await fastest(page);
      const paused = await playPast(page, 60);
      await openWhatIf(page);
      const sheet = page.locator("#inspector");
      await sheet.locator('[data-v33-branch="moment"] b', { hasText: new RegExp("tick " + paused + "$") }).waitFor();
      await step(page, "arms");
      await sheet.locator('[data-v33-branch-kind="weather"]').click();
      facts["change"] = await sheet.locator('[data-v33-branch="change"]').innerText();
      await step(page, "measure");
      await sheet.getByRole("group", { name: "Compare for" }).getByRole("button", { name: "30 min" }).click();
      const kept = await savedState(page);
      await page.evaluate(() => { (window as Window & { holdMoney?: boolean }).holdMoney = true; });
      await sheet.locator('[data-v33-branch="start"]').click();
      await page.waitForFunction(() => ((window as Window & { held?: unknown[] }).held ?? []).length > 0);
      await sheet.locator('[data-v33-branch="cancel"]').click();
      await page.evaluate(() => { const scope = window as Window & { holdMoney?: boolean; held?: (() => void)[] }; scope.holdMoney = false; for (const send of (scope.held ?? []).splice(0)) send(); });
      await sheet.locator('[data-v33-branch="refused"]').waitFor();
      facts["cancelled"] = await sheet.locator('[data-v33-branch="refused"]').innerText();
      assert.equal(facts["cancelled"], "Cancelled before any arm started.");
      assert.equal(await page.evaluate(() => (window as Window & { armWorkers?: number }).armWorkers), 0, "no arm worker started");
      assert.equal(await savedState(page), kept, "cancelling changes nothing the live run keeps");
      assert.equal(await liveTick(page), paused);

      await sheet.locator('[data-v33-branch="start"]').click();
      await sheet.locator('[data-v33-branch="headline"], [data-v33-branch="refused"]').first().waitFor({ timeout: 480_000 });
      assert.equal(await sheet.locator('[data-v33-branch="refused"]').count(), 0, "the rain branch runs: " + await sheet.locator('[data-v33-branch="refused"]').allInnerTexts());
      assert.equal(await savedState(page), kept, "branching changes nothing the live run keeps");
      const headline = await sheet.locator('[data-v33-branch="headline"]').innerText();
      await sheet.locator('[data-v33-branch="first"]').click();
      const first = await sheet.locator('[data-v33-branch="first"]').innerText();
      Object.assign(facts, { paused, headline, first, armWorkers: await page.evaluate(() => (window as Window & { armWorkers?: number }).armWorkers),
        history: await sheet.locator('[data-v33-branch="history"]').innerText(), coverage: await sheet.locator('[data-v33-branch="coverage"]').innerText(),
        firstList: await sheet.locator(".v33-branch-list").allInnerTexts() });
      assert.doesNotMatch(headline, /made no difference|ran the same/, "rain in B is a difference");
      assert.doesNotMatch(first, /None$/, "the first change is the sky");
      assert.match(JSON.stringify(facts["firstList"]), /The sky: rain 0% in A, \d+% in B/);
      assert.match(facts["history"] as string, /^Same history in both arms up to the moment, to the coordinate\. A control run of A matched/);
      await shoot(page, "rain-result", facts);
      assert.deepEqual(await axeViolations(page, "#inspector"), [], "What if result AA");
      assert.deepEqual(errors, [], "zero console and page errors");
    } finally {
      if (shots) await writeFile(`${shots}/rain-facts.json`, JSON.stringify({ ...facts, errors }, null, 2));
      await page.close();
    }
  });
});
