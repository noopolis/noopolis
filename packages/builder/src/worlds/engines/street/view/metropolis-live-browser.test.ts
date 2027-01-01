import { choosePlace } from "../../../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { test } from "vitest";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { emptyWorkspace, type Person, type Society } from "@noopolis/model";
import { must } from "../../../shared/layout/layout-test-support.ts";
import { cityLimit, launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { idleFor, installPacedClock, leaveUndrawn } from "../../../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;

test("a metropolis resident is visible in the apartment, on the commute and at work", {
  skip: !driver, timeout: 35000,
}, async t => {
  const project: Society = gridSociety(1, { layout: "metropolis" });
  // Keep one resident commuting while another stays home, and keep weather clear so pixels reveal any duplicate avatar.
  const [worker, , student] = [must(project.people[0]), must(project.people[1]), must(project.people[2])];
  project.people = [worker, student];
  const [home, workplace] = [must(worker.teamIds[0]), must(worker.teamIds[1])];
  const keptTeams = new Set(["north", home, workplace, must(student.teamIds[1])]);
  project.teams = project.teams.filter(team => keptTeams.has(team.id));
  for (const team of project.teams) if (team.networks?.[0]?.rooms) team.networks[0].rooms = team.networks[0].rooms.filter(r => r.id !== undefined && keptTeams.has(r.id));
  project.relations = project.relations.filter(r => [worker.id, student.id].includes(r.from) && [worker.id, student.id].includes(r.to));
  worker.trips = [{ id: "commute", from: home, to: workplace, departure: "08:00", minutes: 5, mode: "Walk", channels: [] }];
  student.trips = [];
  // Live playback defaults to real time; at 10x a 5 s street tick takes 500 ms, so the commute fits the test.
  project.liveSession = { ...project.liveSession, startMinute: 479.75, weather: false, speed: 10 };
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 1280, height: 850 } });
  const capture = async (name: string) => {
    const dir = process.env.NOOPOLIS_LIVE_ARTIFACTS;
    if (!dir) return;
    await mkdir(dir, { recursive: true });
    await page.screenshot({ path: path.join(dir, name + ".png") });
  };
  // The test reads where the residents are; only the captures need a picture.
  if (!process.env.NOOPOLIS_LIVE_ARTIFACTS) await leaveUndrawn(page);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.context().setOffline(true);
  const url = new URL("../../../../../dist/offline.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  const pane = page.locator('[data-pane="world"] .orbit-pane[data-skin="metropolis"]');
  const seat = (person: Person) => pane.locator('.city-resident[data-place-kind=person][data-orbit-id="' + person.id + '"]');
  const street = pane.locator(".live-world-status");
  await street.waitFor({ state: "attached" });
  assert.match(String(await street.textContent()), /2 agents in place/);
  assert.equal(await pane.getAttribute("data-cut-depth"), "0");
  assert.equal(await pane.locator(".live-world-layer").count(), 0, "residents underneath closed roofs leave no avatars on the street");
  await capture("metropolis-closed-apartment");

  await choosePlace(pane, home);
  await seat(worker).waitFor({ state: "visible" });
  await seat(student).waitFor({ state: "visible" });
  await capture("metropolis-home");
  await choosePlace(pane, workplace);
  await seat(worker).waitFor({ state: "attached" });
  assert.equal(await seat(worker).isVisible(), false, "the worker has not reached their desk");
  await pane.locator(".map-dock").hover();
  await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
  await page.getByRole("button", { name: "Play live simulation" }).click();
  await page.waitForFunction(() => {
    const world = document.querySelector<HTMLElement>('[data-pane="world"] .orbit-pane');
    return world?.dataset["liveAgents"] === "1" && !!world.querySelector(".live-world-status")?.textContent?.includes("1 agent travelling");
  });
  assert.equal(await pane.locator(".live-world-layer").count(), 0, "the commuter belongs to the depth-tested street scene");
  assert.ok(Number(await pane.getAttribute("data-live-vehicles")) > 0, "traffic joins the live street");
  await capture("metropolis-commute");
  await page.waitForFunction(() => {
    const world = document.querySelector<HTMLElement>('[data-pane="world"] .orbit-pane');
    return Number(world?.dataset["liveTick"]) >= 5 && world?.dataset["liveAgents"] === "0";
  });
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  await choosePlace(pane, workplace);
  await seat(worker).waitFor({ state: "visible" });
  await capture("metropolis-workplace");
  await choosePlace(pane, home);
  await seat(student).waitFor({ state: "visible" });
  assert.equal(await seat(worker).isVisible(), false);
  assert.deepEqual(errors, []);
});

test("the city preset opens from Welcome, shows walkable paths and sleeps when hidden", {
  skip: !driver, timeout: cityLimit(30_000),
}, async t => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 1280, height: 850 }, offline: true });
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await installPacedClock(page);
  await page.goto(new URL("../../../../../dist/offline.html", import.meta.url).href);
  await page.locator('[data-action="start-template"][data-id="society-amsterdam"]').click();
  const city = page.locator('.orbit-pane[data-skin="amsterdam"]');
  const dock = page.locator(".live-dock");
  await page.waitForFunction(() => document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"] === "0");
  assert.match(String(await city.locator(".live-world-status").textContent()), /63 agents in place/);
  const screenshot = () => city.locator("#orbit").screenshot();
  const before = await screenshot();
  await city.locator(".map-dock").hover();
  const layers = city.getByRole("button", { name: "Map layers", exact: true });
  await layers.click();
  const walkways = city.getByRole("button", { name: "Show walkways", exact: true });
  await walkways.click();
  assert.equal(await walkways.getAttribute("aria-pressed"), "true");
  await layers.click();
  await page.mouse.move(640, 10);
  assert.notDeepEqual(await screenshot(), before);
  const directory = process.env.NOOPOLIS_LIVE_ARTIFACTS;
  if (directory) { await mkdir(directory, { recursive: true }); await page.screenshot({ path: path.join(directory, "amsterdam-walkways.png") }); }
  await choosePlace(city, "karthuizer-hofje");
  await city.getByLabel("Karthuizer Hofje paths and benches").waitFor();
  await city.locator(".map-dock").hover();
  assert.equal(await city.getByRole("button", { name: "Street plan", exact: true }).count(), 1);
  await page.getByRole("button", { name: "Play live simulation" }).click();
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) >= 1);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.locator('.live-dock[aria-busy="false"]').waitFor();
  const held = await dock.getAttribute("data-live-tick");
  // Longer than a playback step: a hidden page schedules none.
  await idleFor(page, 1000);
  assert.equal(await dock.getAttribute("data-live-tick"), held);
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForFunction((n: string | null) => Number(document.querySelector<HTMLElement>(".live-dock")?.dataset["liveTick"]) > Number(n), held);
  assert.deepEqual(errors, []);
});
