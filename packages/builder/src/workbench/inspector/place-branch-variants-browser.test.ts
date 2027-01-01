// Named What if drafts across two tabs of one browser: a replacement confirmed in one tab names the exact record it
// chose, so the other tab editing that record, or removing it and saving one again under its name, makes the choice
// stale and nothing is written until the user chooses again. An unrelated edit elsewhere, a storage error, Cancel and a
// reload all keep every record. NOOPOLIS_WHATIF_SHOTS=<folder> captures the stale state.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { axeViolations } from "../world-pane/v33-browser-test-support.ts";
import { openWhatIf, shoot as shootAt, step } from "./place-branch-test-support.ts";

const shots = process.env["NOOPOLIS_WHATIF_SHOTS"];
type Row = { name: string; rev?: string; draft: { window: number } };
const stored = (page: Page): Promise<string> => page.evaluate(() => Object.entries(localStorage).find(([key]) => key.endsWith("#named"))?.[1] ?? "");
const rows = async (page: Page): Promise<Row[]> => JSON.parse(await stored(page) || "[]") as Row[];
const field = (page: Page, key: string) => page.locator(`#inspector [data-v33-branch="${key}"]`);
const compareFor = (page: Page, label: string) => page.locator("#inspector").getByRole("group", { name: "Compare for" }).getByRole("button", { name: label, exact: true }).click();
async function save(page: Page, name: string): Promise<void> {
  await field(page, "variant-name").fill(name);
  await field(page, "variant-save").click();
}
/** Starts a replacement in `page`: saves `name`, which asks, and chooses `target`. */
async function begin(page: Page, name: string, target: string): Promise<void> {
  await save(page, name);
  await field(page, "variant-replace").waitFor();
  await field(page, "variant-replace-pick").selectOption(target);
}

describe.skipIf(!driver)("V33 What if drafts across tabs", () => {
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

  test("a confirmation is bound to the record chosen: edits and remakes in another tab make it stale, other writes stay", { timeout: 600_000 }, async () => {
    const society = validateSociety(registryDocument("society/scene-brewed-awakening"));
    // Two tabs share one browser profile, so one localStorage, as two tabs of the app do.
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const page = await context.newPage(), peer = await context.newPage(), errors: string[] = [];
    for (const tab of [page, peer]) {
      tab.on("pageerror", (err) => errors.push("pageerror: " + err.message));
      tab.on("console", (msg) => { if (msg.type() === "error") errors.push("console.error: " + msg.text()); });
    }
    await openWithWorkspace(page, `${site.origin}canvas/?project=${society.id}#world`, { ...emptyWorkspace(), active: society.id, societies: [society] });
    await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
    const facts: Record<string, unknown> = {};
    try {
      await openWhatIf(page);
      await step(page, "measure");
      for (let i = 1; i <= 8; i++) {
        await save(page, "Review " + i);
        await page.locator(`#inspector [data-v33-branch-variant="Review ${i}"]`).waitFor();
      }
      await peer.goto(page.url());
      await peer.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
      await openWhatIf(peer);
      await step(peer, "measure");
      const confirm = field(page, "variant-replace-confirm");

      // The other tab edits the chosen record under its own name: the choice goes stale and nothing is written.
      await compareFor(page, "3 hours");
      await begin(page, "Fresh", "Review 3");
      await compareFor(peer, "2 hours");
      await begin(peer, "Review 3", "Review 3");
      await field(peer, "variant-replace-confirm").click();
      await field(page, "variant-replace-pick").locator('option[value=""]').waitFor({ state: "attached" });
      const edited = await stored(page);
      assert.equal((await rows(page)).find((v) => v.name === "Review 3")?.draft.window, 120);
      assert.match(await field(page, "variant-error").innerText(), /^The draft Review 3 changed in another tab since you chose it, so nothing was replaced\. Choose the draft to replace again\.$/);
      assert.equal(await confirm.isDisabled(), true, "no confirm until chosen again");
      assert.equal(await confirm.innerText(), "Choose a draft to replace");
      assert.equal(await field(page, "variant-name").inputValue(), "Fresh", "the unsaved name stays");
      facts["stale"] = await field(page, "variant-replace").innerText();
      await shootAt(shots, axeViolations, page, "variant-stale", facts);
      assert.equal(await stored(page), edited, "the other tab's edit stands");

      // A fresh, explicit choice replaces the record as it is now.
      await field(page, "variant-replace-pick").selectOption("Review 3");
      await confirm.click();
      await page.locator('#inspector [data-v33-branch-variant="Fresh"]').waitFor();
      const fresh = await rows(page);
      assert.equal(fresh[0]?.name, "Fresh");
      assert.equal(fresh[0]?.draft.window, 180);
      assert.equal(JSON.stringify(fresh.slice(1)), JSON.stringify(JSON.parse(edited).filter((v: Row) => v.name !== "Review 3")), "the seven others byte for byte");

      // The other tab removes the chosen record and saves a new one under its name: still stale.
      await begin(page, "Another", "Review 1");
      await peer.getByRole("button", { name: "Remove the draft Review 1", exact: true }).click();
      await save(peer, "Review 1");
      await peer.locator('#inspector [data-v33-branch-variant="Review 1"]').waitFor();
      await field(page, "variant-replace-pick").locator('option[value=""]').waitFor({ state: "attached" });
      const remade = await stored(page);
      assert.equal(await confirm.isDisabled(), true);
      assert.match(await field(page, "variant-error").innerText(), /^The draft Review 1 (changed in another tab since you chose it|is no longer kept here), so nothing was replaced/);
      assert.equal(await stored(page), remade);

      // An unrelated edit in the other tab leaves this tab's choice standing, and both writes are kept.
      await field(page, "variant-replace-pick").selectOption("Review 2");
      await begin(peer, "Review 5", "Review 5");
      await field(peer, "variant-replace-confirm").click();
      await peer.locator('#inspector [data-v33-branch="variant-replace"]').waitFor({ state: "detached" });
      assert.equal(await confirm.isDisabled(), false, "Review 2 is unchanged, so its choice stands");
      // A storage error writes nothing and keeps the choice.
      const before = await stored(page);
      await page.evaluate(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (key: string, value: string) { if (key.endsWith("#named")) throw new Error("QuotaExceededError"); set.call(this, key, value); }; });
      await confirm.click();
      assert.match(await field(page, "variant-error").innerText(), /could not be kept in this browser .*QuotaExceededError.*Nothing changed\./);
      assert.equal(await stored(page), before);
      await page.reload();
      await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
      await openWhatIf(page);
      await step(page, "measure");
      await begin(page, "Another", "Review 2");
      await confirm.click();
      await page.locator('#inspector [data-v33-branch-variant="Another"]').waitFor();
      const done = await rows(page);
      assert.deepEqual(done.map((v) => v.name).sort(), ["Another", "Fresh", "Review 1", "Review 4", "Review 5", "Review 6", "Review 7", "Review 8"]);
      assert.equal(JSON.stringify(done.slice(1)), JSON.stringify(JSON.parse(before).filter((v: Row) => v.name !== "Review 2")), "the other seven byte for byte");

      // Cancel writes nothing, and a reload shows the same records.
      const kept = await stored(page);
      await begin(page, "Late", "Review 4");
      await field(page, "variant-replace-cancel").click();
      assert.equal(await stored(page), kept);
      await page.reload();
      await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
      assert.equal(await stored(page), kept, "the same records after a reload");
      facts["final"] = done.map((v) => v.name);
      assert.deepEqual(errors, [], "zero console and page errors");
    } finally {
      if (shots) await writeFile(`${shots}/variant-tabs-facts.json`, JSON.stringify({ ...facts, errors }, null, 2));
      await context.close();
    }
  });
  test("overlapping replacements of one record: under the shared lock the second is refused; with no lock nothing is written", { timeout: 600_000 }, async () => {
    const society = validateSociety(registryDocument("society/scene-brewed-awakening"));
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    // Neither tab hears the other's writes, so only the lock and the stored revision can keep them apart.
    await context.addInitScript(() => window.addEventListener("storage", (event) => { if (event.key?.endsWith("#named")) event.stopImmediatePropagation(); }, true));
    const left = await context.newPage(), right = await context.newPage(), errors: string[] = [];
    for (const tab of [left, right]) tab.on("pageerror", (err) => errors.push("pageerror: " + err.message));
    const facts: Record<string, unknown> = {};
    try {
      await openWithWorkspace(left, `${site.origin}canvas/?project=${society.id}#world`, { ...emptyWorkspace(), active: society.id, societies: [society] });
      for (const tab of [left, right]) {
        if (tab === right) await right.goto(left.url());
        await tab.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
        await openWhatIf(tab);
        await step(tab, "measure");
      }
      for (const name of ["Review 1", "Review 2"]) {
        await save(left, name);
        await left.locator(`#inspector [data-v33-branch-variant="${name}"]`).waitFor();
      }
      await right.reload();
      await right.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
      await openWhatIf(right);
      await step(right, "measure");
      await compareFor(left, "2 hours");
      await compareFor(right, "3 hours");
      // A taken name asks which draft to replace; each tab then renames its replacement.
      await begin(left, "Review 1", "Review 1");
      await field(left, "variant-name").fill("Left");
      await begin(right, "Review 1", "Review 1");
      await field(right, "variant-name").fill("Right");
      // Hold the lock, so both confirmations queue, the left one first, then let them run one after the other.
      const queued = (count: number) => left.waitForFunction(async (want) => (await navigator.locks.query()).pending?.filter((l) => l.name === "noopolis.whatif.variants").length === want, count);
      await left.evaluate(() => { void navigator.locks.request("noopolis.whatif.variants", () => new Promise<void>((release) => { (window as Window & { release?: () => void }).release = release; })); });
      await field(left, "variant-replace-confirm").click();
      await queued(1);
      await field(right, "variant-replace-confirm").click();
      await queued(2);
      await left.evaluate(() => (window as Window & { release?: () => void }).release?.());
      for (const tab of [left, right]) await tab.locator('#inspector [data-v33-branch="variants"][aria-busy="false"]').waitFor();
      const after = await rows(left);
      facts["afterOverlap"] = after.map((v) => v.name + " " + v.draft.window);
      assert.deepEqual(after.map((v) => v.name).sort(), ["Left", "Review 2"], "one replacement, and the other draft kept");
      assert.equal(after.find((v) => v.name === "Left")?.draft.window, 120);
      assert.match(await field(right, "variant-error").innerText(), /^The draft Review 1 is no longer kept here, so nothing was replaced\./, "the second is refused, not reported as saved");
      assert.equal(await field(right, "variant-name").inputValue(), "Right", "its typed name stays");

      // A browser without the lock writes nothing and says so, keeping the typed name and every record.
      await right.addInitScript(() => Object.defineProperty(navigator, "locks", { value: undefined }));
      await right.reload();
      await right.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
      await openWhatIf(right);
      await step(right, "measure");
      const kept = await stored(right);
      await save(right, "No lock");
      assert.equal(await field(right, "variant-error").innerText(), "This browser cannot stop two tabs from writing drafts over each other, so nothing was saved or removed. Your setup and the name you typed stay as they are.");
      assert.equal(await field(right, "variant-name").inputValue(), "No lock");
      assert.equal(await stored(right), kept);
      await right.getByRole("button", { name: "Remove the draft Review 2", exact: true }).click();
      await right.locator('#inspector [data-v33-branch="variants"][aria-busy="false"]').waitFor();
      assert.equal(await stored(right), kept, "nor removed");
      await left.reload();
      await left.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
      assert.equal(await stored(left), kept, "the same records after a reload");
      assert.deepEqual(errors, [], "zero page errors");
    } finally {
      if (shots) await writeFile(`${shots}/variant-overlap-facts.json`, JSON.stringify({ ...facts, errors }, null, 2));
      await context.close();
    }
  });
});
