// A run recorded before its city's stops were moved keeps its waiting places: opened again, the page draws the signs there too.
import assert from "node:assert/strict";
import { test } from "vitest";
import type { Page } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { amsterdamSociety } from "../../simulation/cities/index.ts";
import { prepareSession } from "../../simulation/live/index.ts";
import { OLD_STOPS_EVENT } from "../../worlds/contract/index.ts";

// Two people in the whole city: its trams, buses and stops are the same, and it plays a tick every 250 ms.
function smallAmsterdam() {
  const town = { ...amsterdamSociety(), id: "old-stops-town" };
  town.people = town.people.slice(0, 2);
  for (const person of town.people) delete person.trips;
  const places = new Set(town.people.flatMap((person) => person.teamIds));
  town.teams = town.teams.filter((team) => places.has(team.id));
  for (const team of town.teams) { team.parentId = null; team.leadId = null; delete team.cityDistrict; }
  town.outdoorPlaces = []; town.relations = [];
  town.liveSession = { ...town.liveSession, speed: 60 };
  delete town.population; delete town.polities; delete town.districts;
  return validateSociety(town);
}

type Poses = Record<string, Record<string, readonly number[]>>;

// Waits until the run is saved whole, and puts other waiting `poses` into it.
const saved = (page: Page, id: string, poses?: Poses) => page.waitForFunction(([id, poses]) => new Promise<boolean>((resolve) => {
  const open = indexedDB.open("noopolis-saved-runs", 1);
  open.onerror = () => resolve(false);
  open.onsuccess = () => {
    const tx = open.result.transaction("checkpoint", "readwrite"), store = tx.objectStore("checkpoint");
    const head = store.get(id), input = store.get([id, "input"]);
    let whole = false;
    input.onsuccess = () => {
      whole = !!head.result?.source && head.result.tick > 1 && input.result?.source === head.result.source;
      if (!whole || !poses) return;
      input.result.input.settings.transitStopPoses = poses;
      store.put(input.result, [id, "input"]);
    };
    tx.oncomplete = () => { open.result.close(); resolve(whole); };
    tx.onabort = () => resolve(false);
  };
}), [id, poses] as const, { polling: 500 });

test("a saved run with old waiting places draws the old stops as it opens again, a new run the new ones", { skip: !driver, timeout: 300_000 }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const town = smallAmsterdam();
  const poses = prepareSession(town, false, undefined, true).input?.settings.transitStopPoses as Poses | undefined;
  assert.ok(poses, "an older build's waiting places");
  await page.addInitScript((event) => addEventListener(event, (e) => { document.documentElement.dataset["oldStops"] = String((e as CustomEvent<{ old: boolean }>).detail.old); }), OLD_STOPS_EVENT);
  const origin = process.env["NOOPOLIS_TEST_ORIGIN"];
  const world = origin ? new URL("canvas?project=" + town.id, origin).href : new URL("../../../dist/offline.html?page=canvas&project=" + town.id, import.meta.url).href;
  const plays = (from: number) => page.waitForFunction((tick) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= tick, from);
  await openWithWorkspace(page, world, { ...emptyWorkspace(), active: town.id, societies: [town] });
  await plays(4);
  assert.equal(await page.locator("html").getAttribute("data-old-stops"), null, "a new run stands at the new stops");
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  await saved(page, town.id);
  await page.goto("about:blank");
  await page.goto(world);
  await page.locator('.live-dock[aria-busy="false"][data-live-tick]').waitFor();
  assert.equal(await page.locator("html").getAttribute("data-old-stops"), null, "nor does the same run opened again");
  await saved(page, town.id, poses);
  await page.reload();
  await page.locator('html[data-old-stops="true"]').waitFor({ state: "attached" });
});
