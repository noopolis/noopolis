// What if workflows from the Design-Board v33 Drafts board on the café's real records: two named drafts at one shop
// reopen after a reload with their own change, instruments, outcome and span (draftaaa, whatifmeasure); arm B withholds
// a message the design schedules (withheld, messagepair); Cancel mid-run shows nothing and changes nothing; and the same
// draft run twice gives the same result. NOOPOLIS_WHATIF_SHOTS=<folder> captures each step at four sizes.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { validateSociety } from "@noopolis/model";
import { buildingChats } from "../../simulation/live/index.ts";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { axeViolations, openScene } from "../world-pane/v33-browser-test-support.ts";
import { fastest, liveTick, openWhatIf, playPast, savedState, shoot as shootAt, step } from "./place-branch-test-support.ts";

const shots = process.env["NOOPOLIS_WHATIF_SHOTS"];
const shoot = (page: Page, name: string, facts: Record<string, unknown>): Promise<void> => shootAt(shots, axeViolations, page, name, facts);
const pressed = (page: Page, scope: string, name: string): Promise<string | null> =>
  page.locator("#inspector " + scope).getByRole("button", { name, exact: true }).getAttribute("aria-pressed");

describe.skipIf(!driver)("V33 place What if workflows", () => {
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

  test("named drafts reopen after a reload; B withholds a scheduled chat message; Cancel shows nothing and a rerun repeats the result", { timeout: 600_000 }, async () => {
    const base = validateSociety(registryDocument("society/scene-brewed-awakening"));
    const chat = buildingChats(base)[0]!;
    const society = validateSociety({ ...base, liveSession: { ...base.liveSession, transmissions: [
      { id: "spare-key", channel: "chat", at: "07:20", text: "I left a spare by the door.", sender: "City newsroom", building: chat.building }] } });
    const { page, errors } = await openScene(browser, site.origin, society);
    const facts: Record<string, unknown> = {};
    try {
      await fastest(page);
      const paused = await playPast(page, 60);
      await openWhatIf(page);
      const sheet = page.locator("#inspector");
      await sheet.locator('[data-v33-branch="moment"] b', { hasText: new RegExp("tick " + paused + "$") }).waitFor();
      // Draft one: withhold the 07:20 chat message, count stops over the first half hour, with mood and no spending.
      await step(page, "arms");
      await sheet.locator('[data-v33-branch-kind="withhold"]').click();
      facts["withheld"] = await sheet.locator('[data-v33-branch="withheld"] option:checked').innerText();
      assert.match(facts["withheld"] as string, /^07:20 · Building chat · I left a spare by the door\.$/);
      facts["change"] = await sheet.locator('[data-v33-branch="change"]').innerText();
      await step(page, "measure");
      await sheet.getByRole("group", { name: "Compare for" }).getByRole("button", { name: "1 hour" }).click();
      await sheet.locator('[data-v33-branch-measure="spending"]').click();
      await sheet.locator('[data-v33-branch-measure="mood"]').click();
      await sheet.locator('[data-v33-branch-measure="entries"]').click();
      assert.equal(await sheet.locator('[data-v33-branch="primary"]').getByRole("button", { name: "Entries" }).isDisabled(), true, "Entries off cannot be counted first");
      await sheet.locator('[data-v33-branch="primary"]').getByRole("button", { name: "Stops" }).click();
      await sheet.locator('[data-v33-branch="span"]').getByRole("button", { name: "The first 30 min" }).click();
      await shoot(page, "workflow-measure", facts);
      await sheet.locator('[data-v33-branch="variant-name"]').fill("Withhold the key");
      await sheet.locator('[data-v33-branch="variant-save"]').click();
      await sheet.locator('[data-v33-branch-variant="Withhold the key"]').waitFor();
      // Draft two: a City TV bulletin over two hours, entries over the last hour.
      await step(page, "arms");
      await sheet.locator('[data-v33-branch-kind="message"]').click();
      await step(page, "measure");
      await sheet.getByRole("group", { name: "Compare for" }).getByRole("button", { name: "2 hours" }).click();
      await sheet.locator('[data-v33-branch-measure="entries"]').click();
      await sheet.locator('[data-v33-branch="primary"]').getByRole("button", { name: "Entries" }).click();
      await sheet.locator('[data-v33-branch="span"]').getByRole("button", { name: "The last hour" }).click();
      await sheet.locator('[data-v33-branch="variant-name"]').fill("Bulletin, two hours");
      await sheet.locator('[data-v33-branch="variant-save"]').click();
      await sheet.locator('[data-v33-branch-variant="Bulletin, two hours"]').waitFor();

      await page.reload();
      await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
      await openWhatIf(page);
      await step(page, "measure");
      facts["variants"] = await sheet.locator('[data-v33-branch="variants"]').innerText();
      assert.match(facts["variants"] as string, /Bulletin, two hours\n.*Message · 2 hours · 1 pair[\s\S]*Withhold the key\n.*Withheld message · 1 hour · 1 pair/);
      await sheet.locator('[data-v33-branch-variant="Withhold the key"] button').first().click();
      assert.equal(await pressed(page, '[data-v33-branch="primary"]', "Stops"), "true", "its outcome came back");
      assert.equal(await pressed(page, '[data-v33-branch="span"]', "The first 30 min"), "true", "its span came back");
      assert.equal(await sheet.locator('[data-v33-branch-measure="mood"]').getAttribute("aria-pressed"), "true");
      assert.equal(await sheet.locator('[data-v33-branch-measure="spending"]').getAttribute("aria-pressed"), "false");
      assert.equal(await sheet.locator('[data-v33-branch-measure="entries"]').getAttribute("aria-pressed"), "false", "Entries stayed off");
      assert.equal(await sheet.getByRole("group", { name: "Compare for" }).getByRole("button", { name: "1 hour" }).getAttribute("aria-pressed"), "true");
      await sheet.locator('[data-v33-branch-variant="Bulletin, two hours"] button').first().click();
      assert.equal(await pressed(page, '[data-v33-branch="span"]', "The last hour"), "true", "the other draft keeps its own span");
      await sheet.locator('[data-v33-branch-variant="Withhold the key"] button').first().click();
      await step(page, "arms");
      assert.equal(await sheet.locator('[data-v33-branch-kind="withhold"]').getAttribute("aria-pressed"), "true", "its change came back");
      await shoot(page, "workflow-reopened", facts);
      await step(page, "measure");

      // Cancel while the arms run: nothing shows and nothing the run keeps changes.
      const kept = await savedState(page), now = await liveTick(page);
      const cancelled = page.evaluate(() => new Promise<void>((resolve, reject) => {
        const root = document.querySelector("#inspector");
        if (!root) { reject(new Error("Missing #inspector")); return; }
        const tryCancel = (): boolean => {
          const progress = root.querySelector<HTMLProgressElement>('[data-v33-branch="running"] progress');
          const button = root.querySelector<HTMLButtonElement>('[data-v33-branch="cancel"]');
          if (!progress || !button || progress.value <= 0) return false;
          button.click();
          return true;
        };
        const observer = new MutationObserver(() => { if (tryCancel()) { observer.disconnect(); resolve(); } });
        observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["value"] });
      }));
      await sheet.locator('[data-v33-branch="start"]').click();
      await cancelled;
      await sheet.locator('[data-v33-branch="refused"]').waitFor();
      facts["cancelled"] = await sheet.locator('[data-v33-branch="refused"]').innerText();
      assert.equal(facts["cancelled"], "Cancelled");
      assert.equal(await sheet.locator('[data-v33-branch="headline"]').count(), 0, "a cancelled run shows nothing");
      assert.equal(await savedState(page), kept);

      const run = async (): Promise<{ headline: string; primary: string; instruments: string; history: string; coverage: string }> => {
        await sheet.locator('[data-v33-branch="start"]').click();
        await sheet.locator('[data-v33-branch="headline"], [data-v33-branch="refused"]').first().waitFor({ timeout: 480_000 });
        assert.equal(await sheet.locator('[data-v33-branch="refused"]').count(), 0, "the withhold branch runs: " + await sheet.locator('[data-v33-branch="refused"]').allInnerTexts());
        const read = async (key: string): Promise<string> => sheet.locator(`[data-v33-branch="${key}"]`).innerText();
        return { headline: await read("headline"), primary: await read("primary"), instruments: await read("instruments"), history: await read("history"), coverage: await read("coverage") };
      };
      const first = await run();
      Object.assign(facts, { first });
      assert.match(first.primary, /^Stops · \d\d:\d\d to \d\d:\d\d\nA: \d+ stops\nB: \d+ stops$/);
      assert.match(first.history, /^Same history in both arms up to the moment, to the coordinate\. A control run of A matched/);
      const instruments = sheet.locator('[data-v33-branch="instruments"]');
      assert.match(await instruments.getByRole("group", { name: "Spread" }).innerText(), /^Spread\nA: 1 bulletin · \d+ of \d+ people reached by phone · reposts not measured\nB: No bulletin \(measured\)$/, "A sends it, B withholds it");
      assert.equal(await instruments.getByRole("group", { name: "Mood" }).count(), 1, "mood was picked");
      assert.equal(await instruments.getByRole("group", { name: "Spending" }).count(), 0, "spending was not");
      assert.equal(await sheet.locator('[data-v33-branch="chart"], [data-v33-branch="entries"]').count(), 0, "Entries off: no door count chart");
      assert.doesNotMatch(first.headline, /ran the same|made no difference/, "the arms differ by the message");
      await shoot(page, "workflow-result", facts);
      assert.deepEqual(await axeViolations(page, "#inspector"), [], "What if result AA");
      await sheet.getByRole("button", { name: "Change the setup" }).click();
      const second = await run();
      facts["second"] = second;
      assert.deepEqual(second, first, "the same draft from the same moment gives the same result");
      assert.equal(await savedState(page), kept, "branching changes nothing the live run keeps");
      assert.equal(await liveTick(page), now);
      assert.deepEqual(errors, [], "zero console and page errors");
    } finally {
      if (shots) await writeFile(`${shots}/workflow-facts.json`, JSON.stringify({ ...facts, errors }, null, 2));
      await page.close();
    }
  });

  test("a ninth named draft drops none of the eight: the user replaces one or cancels, and a reload keeps the choice", { timeout: 300_000 }, async () => {
    const base = validateSociety(registryDocument("society/scene-brewed-awakening"));
    const { page, errors } = await openScene(browser, site.origin, base);
    const facts: Record<string, unknown> = {};
    const names = async (): Promise<string[]> => page.locator("#inspector [data-v33-branch-variant]").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-v33-branch-variant") ?? ""));
    try {
      await openWhatIf(page);
      const sheet = page.locator("#inspector");
      await step(page, "measure");
      for (let i = 1; i <= 8; i++) {
        await sheet.locator('[data-v33-branch="variant-name"]').fill("Review " + i);
        await sheet.locator('[data-v33-branch="variant-save"]').click();
        await sheet.locator(`[data-v33-branch-variant="Review ${i}"]`).waitFor();
      }
      const eight = await names(), stored = (): Promise<string> => page.evaluate(() => Object.entries(localStorage).find(([key]) => key.endsWith("#named"))?.[1] ?? "");
      assert.equal(eight.length, 8);
      const records = (text: string): { name: string }[] => JSON.parse(text) as { name: string }[], eightRecords = records(await stored());
      await sheet.locator('[data-v33-branch="variant-full"]').waitFor();
      await sheet.getByRole("group", { name: "Compare for" }).getByRole("button", { name: "3 hours" }).click();
      await sheet.locator('[data-v33-branch="variant-name"]').fill("Review 9");
      await sheet.locator('[data-v33-branch="variant-save"]').click();
      const replace = sheet.locator('[data-v33-branch="variant-replace"]');
      await replace.waitFor();
      facts["limit"] = await replace.innerText();
      assert.deepEqual(await names(), eight, "the ninth save drops nothing");
      await shoot(page, "variant-limit", facts);
      await replace.locator('[data-v33-branch="variant-replace-cancel"]').click();
      assert.deepEqual(await names(), eight, "cancel keeps all eight");
      assert.equal(await sheet.locator('[data-v33-branch="variant-name"]').inputValue(), "Review 9", "the unsaved name stays");
      assert.equal(await sheet.getByRole("group", { name: "Compare for" }).getByRole("button", { name: "3 hours" }).getAttribute("aria-pressed"), "true", "the unsaved setup stays");
      await sheet.locator('[data-v33-branch="variant-save"]').click();
      await replace.locator('[data-v33-branch="variant-replace-pick"]').selectOption("Review 4");
      await replace.locator('[data-v33-branch="variant-replace-confirm"]').click();
      await sheet.locator('[data-v33-branch-variant="Review 9"]').waitFor();
      const after = await names();
      assert.equal(after.length, 8);
      assert.ok(after.includes("Review 9") && !after.includes("Review 4") && after.includes("Review 1"), "only the chosen draft was replaced: " + after.join(", "));
      assert.equal(JSON.stringify(records(await stored()).slice(1)), JSON.stringify(eightRecords.filter((v) => v.name !== "Review 4")), "the seven others byte for byte");
      await page.reload();
      await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
      await openWhatIf(page);
      await step(page, "measure");
      assert.deepEqual((await names()).sort(), [...after].sort(), "the same eight after a reload");
      await sheet.locator('[data-v33-branch-variant="Review 9"] button').first().click();
      assert.equal(await sheet.getByRole("group", { name: "Compare for" }).getByRole("button", { name: "3 hours" }).getAttribute("aria-pressed"), "true", "Review 9 reopens with its window");
      facts["after"] = after;
      // Renaming while a replacement is confirmed: a name another draft holds blocks the confirm and nothing is written.
      const kept = await stored(), name = sheet.locator('[data-v33-branch="variant-name"]'), confirm = replace.locator('[data-v33-branch="variant-replace-confirm"]');
      await name.fill("Collision probe");
      await sheet.locator('[data-v33-branch="variant-save"]').click();
      await replace.locator('[data-v33-branch="variant-replace-pick"]').selectOption("Review 2");
      assert.equal(await confirm.innerText(), "Replace Review 2 with Collision probe");
      for (const taken of ["Review 3", "review  3"]) {
        await name.fill(taken);
        assert.equal(await confirm.isDisabled(), true, taken + " blocks the confirm");
        assert.match(await replace.locator('[data-v33-branch="variant-blocked"]').innerText(), /^Another draft is named Review 3\. Rename this setup, or pick Review 3 to replace\. Nothing was saved\.$/);
      }
      facts["blocked"] = await replace.innerText();
      await shoot(page, "variant-blocked", facts);
      await name.fill("Review 10");
      assert.equal(await confirm.isDisabled(), false);
      assert.equal(await confirm.innerText(), "Replace Review 2 with Review 10", "the confirm names what it will do after the edit");
      await replace.locator('[data-v33-branch="variant-replace-cancel"]').click();
      assert.equal(await stored(), kept, "cancel writes nothing");
      // A plain save under a taken name asks which draft to replace, in any case or spacing.
      await name.fill(" review 1");
      await sheet.locator('[data-v33-branch="variant-save"]').click();
      assert.equal(await replace.locator('[data-v33-branch="variant-replace-pick"]').inputValue(), "Review 1");
      assert.match(await replace.innerText(), /A draft named Review 1 is kept here\. Replace it, or rename this setup\./);
      await replace.locator('[data-v33-branch="variant-replace-cancel"]').click();
      assert.equal(await stored(), kept, "asking writes nothing");
      await page.reload();
      await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 90_000 });
      assert.equal(await stored(), kept, "the same drafts after a reload");
      assert.deepEqual(errors, [], "zero console and page errors");
    } finally {
      if (shots) await writeFile(`${shots}/variant-limit-facts.json`, JSON.stringify({ ...facts, errors }, null, 2));
      await page.close();
    }
  });
});
