// An authored Berlin household works half a day. A fresh tab has only browser storage to recover the run.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "vitest";
import type { Page } from "playwright-core";
import { emptyWorkspace, setPayroll, STORAGE, validateSociety } from "@noopolis/model";
import { berlinSociety } from "../../simulation/cities/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist } from "../../../scripts/static-site-driver.ts";
import { playToTick } from "../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

function berlinCorner() {
  const town = berlinSociety();
  town.id = "berlin-corner";
  town.name = "Berlin Corner";
  town.people = town.people.slice(0, 2);
  const places = new Set(town.people.flatMap(person => person.teamIds));
  town.teams = town.teams.filter(team => places.has(team.id));
  for (const team of town.teams) { team.parentId = null; team.leadId = null; delete team.cityDistrict; }
  for (const person of town.people) delete person.trips;
  // Give the paid worker a recent journey of his own in the city's chronological feed.
  const worker = town.people.find((person) => person.id === "stefan-becker")!;
  worker.trips = [
    { id: "to-work", from: "home-becker", to: "hauptbahnhof", departure: "08:00", minutes: 15, mode: "Walk", channels: [] },
    { id: "from-work", from: "hauptbahnhof", to: "home-becker", departure: "18:50", minutes: 15, mode: "Walk", channels: [] },
  ];
  town.outdoorPlaces = []; town.relations = [];
  delete town.population;
  delete town.polities; delete town.districts;
  town.liveSession = { startMinute: 420, simSecondsPerTick: 300, speed: 3600, banking: { balance: 100, creditLimit: 200 } };
  setPayroll(town.teams.find(team => team.id === "hauptbahnhof")!, { till: 500, wage: 60, payday: 19 });
  return validateSociety(town);
}
const shots = process.env["NOOPOLIS_SHOT_DIR"];
async function screenshot(page: Page, name: string) {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: path.join(shots, name + ".png") });
}
async function inspect(page: Page, name: string) {
  const dock = page.locator(".live-dock");
  // A reopened project restores its person sheet; the Session panel opens beside it and stays operable.
  await dock.locator(".live-clock").first().click();
  const panel = page.getByRole("region", { name: "Session activity" });
  const feed = await panel.getByLabel("Activity feed").innerText();
  const minds = await panel.locator("[data-mind-lines]").innerText();
  assert.match(minds, /paid a wage of 60/);
  const follow = panel.getByRole("button", { name: "Follow Stefan Becker", exact: true }).first();
  await follow.click();
  // Wait for the flight to Stefan to finish before operating the restored sheet.
  await page.locator('.orbit-pane[data-following="stefan-becker"][data-follow-at]:not([data-camera-transition])').waitFor();
  const inspector = page.locator('#inspector[data-entity="stefan-becker"]');
  await inspector.locator('button[data-action="tab"][data-id="live"]').first().click();
  const holding = inspector.getByLabel("Holding now", { exact: true });
  await holding.getByText("160", { exact: true }).waitFor();
  const profile = await inspector.locator(".pov-now").innerText();
  const history = await inspector.locator(".pov-timeline").innerText();
  // V33 opens the person sheet over the Session panel, covering its Close: the clock that opened it closes it.
  if (await panel.isVisible()) await dock.locator(".live-clock").first().click();
  await panel.waitFor({ state: "hidden" });
  await dock.getByRole("button", { name: "Show full timeline" }).click();
  const drawer = page.getByRole("region", { name: "Expanded timeline" });
  const timeline = await drawer.locator(".tl-tracks-col").innerHTML();
  const day = await drawer.getByText(/^Day [0-9,]+$/).first().innerText();
  await screenshot(page, name);
  return { day, tick: await dock.getAttribute("data-live-tick"), clock: await drawer.locator(".tl-clock").innerText(),
    speed: await dock.getAttribute("data-live-speed"), feed, minds, profile, history, timeline };
}

test("Berlin resumes its paid household, profile, Feed and recorded timeline after close and reload", {
  skip: !driver, timeout: 240_000,
}, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  let page = await context.newPage();
  // A web address, because Chrome on Linux opens some second tabs of a local file without what the first one saved.
  const site = await serveDist();
  t.onTestFinished(() => site.close());
  const town = berlinCorner(), home = process.env["NOOPOLIS_TEST_ORIGIN"] ?? site.origin;
  const world = new URL("canvas?project=berlin-corner", home).href;
  await openWithWorkspace(page, world, { ...emptyWorkspace(), active: town.id, societies: [town] });
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= 8);
  // V33 keeps the world card hidden at rest; Edit world is an intervention in Measure, Systems.
  await page.locator('[data-v33-tool="measure"]').click();
  await page.locator('[data-measure="systems"]').click();
  await page.locator('.v33-systems-panel [data-sys-card="interventions"]').click();
  await page.locator('.v33-systems-panel [data-sys-field="edit-world"]').click();
  await page.locator('.world-hud[data-world-mode="edit"]').waitFor();
  const clock = page.locator('.live-dock[aria-busy="false"]');
  await clock.getByRole("button", { name: "Play live simulation" }).waitFor();
  const editTick = await clock.getAttribute("data-live-tick");
  const controls = await clock.locator(".live-play").elementHandle();
  await page.locator('[data-place-building="cafe"]').click();
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)!).societies[0].teams.some((team: { buildingUse: string }) => team.buildingUse === "cafe"), STORAGE);
  await clock.getByRole("button", { name: "Play live simulation" }).waitFor();
  assert.equal(await clock.getAttribute("data-live-tick"), editTick, "adding a café keeps the clock");
  assert.ok(await controls!.evaluate(el => el.isConnected), "editing keeps the same playback controls");
  await page.getByRole("button", { name: "Live", exact: true }).click();
  // The frame rate goes with the pictures only.
  const cadence = !shots ? 0 : page.evaluate(() => new Promise<number>(resolve => {
    let count = 0;
    requestAnimationFrame(start => {
      const sample = (now: number) => {
        if (++count === 120) resolve(count * 1000 / (now - start));
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
  }));
  // Payday is tick 144. Stepping stops the run on the same tick on every machine.
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  await playToTick(page, 146, 84, { passing: "undrawn" });
  const settled = '.live-dock[aria-busy="false"][data-live-tick]';
  await page.locator(settled).waitFor();
  const before = await inspect(page, "before");
  const fps = await cadence;
  await page.close();
  page = await context.newPage();
  await page.goto(home);
  const saved = page.locator('[data-action="open-society"][data-id="berlin-corner"]').first();
  await saved.evaluate(el => new MutationObserver(() => {
    if (el.textContent?.includes("Opening project")) sessionStorage.setItem("saw-opening", "yes");
  }).observe(el, { subtree: true, childList: true, characterData: true }));
  await saved.click();
  await page.locator(settled).getByRole("button", { name: "Play live simulation" }).waitFor();
  assert.equal(await page.evaluate(() => sessionStorage.getItem("saw-opening")), "yes");
  const savedInputMatches = await page.evaluate((id) => new Promise<boolean>((resolve) => {
    const req = indexedDB.open("noopolis-saved-runs", 1);
    req.onerror = () => resolve(false);
    req.onsuccess = () => {
      const tx = req.result.transaction("checkpoint");
      const store = tx.objectStore("checkpoint");
      const head = store.get(id), input = store.get([id, "input"]);
      tx.oncomplete = () => resolve(Boolean(head.result?.source && input.result?.input && input.result?.source === head.result?.source));
      tx.onerror = () => resolve(false);
    };
  }), town.id);
  assert.equal(savedInputMatches, true, "reopening a saved run preserves its recorded session input alongside the checkpoint");
  assert.deepEqual(await inspect(page, "reopen"), before);
  await page.reload();
  await page.locator(settled).getByRole("button", { name: "Play live simulation" }).waitFor();
  assert.deepEqual(await inspect(page, "reload"), before);

  const drawer = page.locator(".timeline-drawer");
  await drawer.evaluate(el => { el.style.width = "281px"; });
  const ticks = await drawer.locator(".tl-ticks span").evaluateAll(labels => labels
    .filter(label => getComputedStyle(label).display !== "none" && getComputedStyle(label).visibility === "visible")
    .map(label => { const r = label.getBoundingClientRect(); return { left: r.left, right: r.right }; }));
  assert.ok(ticks.every((tick, i) => i === 0 || tick.left >= ticks[i - 1]!.right));
  await drawer.evaluate(el => { el.style.removeProperty("width"); });
  const handle = (await page.locator(".tl-playhead").boundingBox())!;
  const rail = (await page.locator(".tl-hero-rail-wrap").boundingBox())!;
  const x = handle.x + 1, y = handle.y + handle.height / 2;
  const hours = Math.max(1, Math.ceil((Number(before.tick) - 132) / 12));
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x - (rail.width * hours) / 24, y, { steps: 8 }); await page.mouse.up();
  const tick = Number(before.tick) - hours * 12;
  assert.ok(tick < 144, `replay tick ${tick} must precede payday (144)`);
  await page.locator('.live-replay-banner[data-replay-tick="' + tick + '"]').waitFor();
  await page.locator('.pov-now[data-tick="' + tick + '"]').waitFor();
  await page.getByLabel("Holding now", { exact: true }).getByText("100", { exact: true }).waitFor();
  assert.doesNotMatch(await page.getByLabel("Mind decisions of Stefan Becker").innerText(), /paid a wage/);
  await screenshot(page, "replay");
  await page.locator(".live-replay-banner").getByRole("button", { name: "Back to live" }).click();
  await page.locator('.pov-now[data-tick="' + before.tick + '"]').waitFor();
  await page.getByLabel("Holding now", { exact: true }).getByText("160", { exact: true }).waitFor();
  await screenshot(page, "live");
  await drawer.locator(".tl-play-btn").click();
  await page.waitForFunction(saved => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= saved + 2, Number(before.tick));
  await drawer.locator(".tl-play-btn").click();
  const continued = await page.locator(settled).getAttribute("data-live-tick");
  await page.getByLabel("Holding now", { exact: true }).getByText("160", { exact: true }).waitFor();
  if (shots) await writeFile(path.join(shots, "result.json"), JSON.stringify({
    day: before.day, clock: before.clock, tick: before.tick, continued, replayTick: tick, balance: 160, replayBalance: 100, fps,
    matched: Object.keys(before), editTick, residents: town.people.length,
  }, null, 2));
});
