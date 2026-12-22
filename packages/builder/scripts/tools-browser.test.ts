// Tools by place in the built app, in headless Chrome: housemates write and read their home network with say and
// read; a cafe scene on the scripted model (an order at the counter, cash handed, a flat white made and taken, a far
// agent on the terrace hearing only the gist); and the Bundles panel, its wake preview and an agent's items.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { emptyWorkspace, setAgentMind, setAgentModel, setPlaceNetwork, validateSociety, type Person, type Society } from "@noopolis/model";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { driver, launchChrome } from "./chrome-driver.ts";
import { openPersonSection, openPlaceTab } from "./sheet-driver.ts";
import { openWithWorkspace, testProviders } from "./workspace-driver.ts";

const shots = process.env.NOOPOLIS_SHOTS ?? await mkdtemp(path.join(tmpdir(), "noopolis-tools-"));
const shot = (name: string): string => path.join(shots, name);
const HOME = "home-4";

async function metropolis(): Promise<Society> {
  const { registryDocument } = await import("../src/simulation/catalog/index.ts");
  return validateSociety(registryDocument("skin/metropolis"));
}

/** The metropolis with one home of two (David and Ingrid) on the scripted model, its home network installed. */
async function household(): Promise<Society> {
  const society = await metropolis();
  const home = society.teams.find((team) => team.id === HOME);
  assert.ok(home);
  setPlaceNetwork(society, home, "household", true);
  for (const person of society.people) if (person.teamIds.includes(HOME)) scripted(person);
  return society;
}

/** A model body on the scripted test model, picked in the agent's own profile. */
function scripted(person: Person): void {
  setAgentMind(person, { body: "llm" });
  setAgentModel(person, { provider: "faux", name: "faux-1" });
}

const script = (...steps: [string, object][]): string => "Script: " + steps.map(([verb, args]) => verb + " " + JSON.stringify(args)).join(" | ");

/**
 * The metropolis with a cafe: Max behind the counter, Dev ordering with cash, Gus on the terrace. The three live in
 * the next household and each walks in through the cafe's door before taking a spot inside.
 */
async function cafe(): Promise<{ society: Society; cafeId: string }> {
  const society = await metropolis();
  const place = society.teams.find((team) => team.id === "home-1");
  assert.ok(place);
  place.name = "Brewed Awakening";
  place.bundles = [
    { bundle: "room-with-rules", params: { rules: "No laptops at the counter.", signs: ["Wifi: brewed"] } },
    { bundle: "counter-service", params: { menu: [{ item: "flat white", price: 4, use: "drink" }, { item: "espresso", price: 3, use: "drink" }] } },
    { bundle: "seating", params: { tables: 2, terrace: 1 } },
    { bundle: "network-access", params: { networks: ["internet"] } },
  ];
  const [max, dev, gus] = society.people.filter((person) => person.teamIds.includes("home-2"));
  assert.ok(max && dev && gus);
  const there: [string, object] = ["go", { to: place.name }];
  const cast = (person: Person, name: string, steps: [string, object][]): void => {
    person.name = name;
    person.instructions = script(...steps);
    scripted(person);
  };
  cast(max, "Max", [there, ["go", { to: "counter" }], ["wait", { for: "table outside" }], ["say", { text: "@dev, what can I get you?" }],
    ["wait", { for: "flat white" }], ["take", { item: "cash 4" }], ["use", { thing: "espresso machine", action: "make flat white" }], ["say", { text: "@dev, flat white" }]]);
  place.bundles[1] = { ...place.bundles[1], bundle: "counter-service", params: { ...place.bundles[1]?.params, staff: [max.id] } };
  cast(dev, "Dev", [there, ["go", { to: "counter" }], ["wait", { for: "@dev" }], ["say", { text: "@max one flat white please" }],
    ["hand", { item: "cash 4", to: "@max" }], ["take", { item: "flat white" }], ["use", { thing: "flat white", action: "drink" }]]);
  dev.items = [{ id: "dev-cash", kind: "money", label: "cash", count: 12 }];
  cast(gus, "Gus", [there, ["go", { to: "terrace 1" }], ["say", { text: "@max, a table outside please", volume: "shout" }], ["read", {}], ["read", {}], ["read", {}], ["read", {}]]);
  return { society, cafeId: place.id };
}

async function open(society: Society, hash: string): Promise<{ page: Page; close: () => Promise<void> }> {
  const browser = await launchChrome();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const url = new URL("../dist/offline.html?page=canvas&project=" + society.id + "#" + hash, import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: society.id, societies: [society] }, {}, testProviders());
  return { page, close: () => browser.close() };
}

/** Plays the session, which wakes every agent's mind from its profile, and opens the session activity. */
async function startRun(page: Page): Promise<void> {
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
  const play = page.getByRole("button", { name: "Play live simulation" });
  if (await play.count()) await play.first().click();
  await page.getByRole("button", { name: "Show session activity" }).click();
}

/** Every line the run's activity log showed, in order, laid over the page for one picture (the log keeps only 30). */
async function logShot(page: Page, lines: string[], name: string): Promise<void> {
  await page.evaluate((all) => {
    const sheet = document.createElement("section");
    sheet.id = "run-log";
    Object.assign(sheet.style, { position: "fixed", inset: "0 auto auto 0", width: "720px", zIndex: "99999", padding: "16px", background: "#14161b", color: "#d8dbe2", font: "13px/1.5 system-ui" });
    for (const line of all) sheet.append(Object.assign(document.createElement("div"), { textContent: line }));
    document.body.append(sheet);
  }, lines);
  await page.locator("#run-log").screenshot({ path: shot(name) });
}

/** The log keeps its last 30 lines; the page gathers every line it ever showed. */
async function gather(page: Page): Promise<void> {
  await page.evaluate(() => {
    const lines = new Set<string>();
    Object.assign(window, { mindLog: lines });
    new MutationObserver(() => {
      document.querySelectorAll("[data-mind-lines] li").forEach((line) => lines.add(Array.from(line.childNodes).map((part) => (part.textContent ?? "").trim()).filter(Boolean).join(" ").replace(/\s+/g, " ")));
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
}

/** Waits until the run's log showed every wanted text, and returns every line it showed. */
async function seen(page: Page, want: string[]): Promise<string[]> {
  const logged = (): Promise<string[]> => page.evaluate(() => [...(window as unknown as { mindLog: Set<string> }).mindLog]);
  await page.waitForFunction((texts) => {
    const log = [...(window as unknown as { mindLog: Set<string> }).mindLog];
    return texts.every((text) => log.some((line) => line.includes(text)));
  }, want, { timeout: 400000, polling: 500 }).catch(async (error: unknown) => { throw Error(String(error) + "\n" + (await logged()).join("\n")); });
  return logged();
}

// A group's tools sit under Settings -> "How they work", an agent's under Configure -> Tools.
async function select(page: Page, id: string, tab?: "How they work"): Promise<void> {
  await page.evaluate((target) => {
    const button = document.createElement("button");
    button.dataset["action"] = "select";
    button.dataset["id"] = target;
    document.querySelector(".viewport")?.append(button);
    button.click();
    button.remove();
  }, id);
  if (tab) await openPlaceTab(page, tab);
  else await openPersonSection(page, "tools");
}

test("a housemate reads what another posted on the home network", { skip: !driver, timeout: 240000 }, async (t) => {
  const { page, close } = await open(await household(), "world");
  t.onTestFinished(close);
  await startRun(page);
  const lines = page.locator("[data-mind-lines]");
  await lines.filter({ hasText: "posts on Household 4 home network" }).waitFor({ timeout: 90000 });
  await lines.filter({ hasText: "reads Household 4 home network" }).filter({ hasText: "We are out of milk" }).waitFor({ timeout: 90000 });
  await page.getByRole("region", { name: "Session activity" }).screenshot({ path: shot("run-post-and-read.png") });
});

test("a cafe scene: order, cash, a flat white made and taken, the gist on the terrace", { skip: !driver, timeout: 480000 }, async (t) => {
  const { society } = await cafe();
  const { page, close } = await open(society, "world");
  t.onTestFinished(close);
  await startRun(page);
  await gather(page);
  const want = ["Max arrives at Brewed Awakening", "Dev arrives at Brewed Awakening", "Gus arrives at Brewed Awakening", "says at the counter: \u201c@max one flat white please\u201d", "holds out cash 4 to Max", "takes cash 4 from Dev",
    "makes a flat white at the espresso machine", "takes the flat white from the counter", "drinks the flat white", "talking at the counter"];
  const log = await seen(page, want);
  assert.ok(log.filter((line) => line.includes("reads what it heard")).every((line) => !line.includes("one flat white please")), log.join("\n"));
  await logShot(page, log, "cafe-run.png");
});

test("a rider boards the city's bus at a stop place and gets off for another", { skip: !driver, timeout: 480000 }, async (t) => {
  const society = await metropolis();
  for (const id of ["home-3", "north-press"]) {
    const team = society.teams.find((entry) => entry.id === id);
    assert.ok(team);
    team.bundles = [{ bundle: "room-with-rules" }, { bundle: "transit-stop" }];
  }
  const clara = society.people.find((person) => person.id === "clara-silva");
  assert.ok(clara);
  clara.instructions = script(["go", { to: "Bus line" }], ["go", { to: "North Printshop" }]);
  // The bus takes hundreds of ticks of 15 seconds; at real time that is hours.
  society.liveSession = { ...society.liveSession, speed: 300 };
  scripted(clara);
  const { page, close } = await open(society, "world");
  t.onTestFinished(close);
  await startRun(page);
  await gather(page);
  const log = await seen(page, ["walks to the stop for the Bus line", "gets off at the stop for North Printshop", "rides the Bus line", "arrives at North Printshop"]);
  await logShot(page, log, "bus-run.png");
});

test("the Bundles panel edits a place, previews its wake and saves a template; an agent holds items", { skip: !driver, timeout: 240000 }, async (t) => {
  const { society, cafeId } = await cafe();
  const { page, close } = await open(society, "canvas");
  t.onTestFinished(close);
  const allGroups = page.getByRole("button", { name: "Open all groups", exact: true });
  const viewport = page.locator(".viewport");
  await allGroups.or(viewport).first().waitFor({ timeout: 90000 });
  if (await allGroups.isVisible()) await allGroups.click();
  await viewport.waitFor({ timeout: 90000 });
  await select(page, cafeId, "How they work");
  const panel = page.locator("section[aria-label='Bundles']");
  await panel.waitFor();
  assert.equal(await panel.locator(".bundle-card").count(), 4);
  await page.locator("#inspector").screenshot({ path: shot("bundles-panel.png") });
  await panel.getByLabel("Add a bundle").selectOption("machine");
  await panel.getByRole("button", { name: "Add bundle", exact: true }).click();
  await panel.locator(".bundle-card").nth(4).waitFor();
  const preview = page.locator("pre[aria-label='Wake preview']");
  await preview.scrollIntoViewIfNeeded();
  assert.match(await preview.innerText(), /Things: espresso machine at the counter \(staff only\)/);
  assert.match(await preview.innerText(), /ticket machine: buy ticket \(cash 3\)/);
  await page.locator("section[aria-label='What an agent sees here']").screenshot({ path: shot("wake-preview.png") });
  await panel.getByRole("button", { name: "Save as template" }).click();
  const dialog = page.locator("dialog[open]");
  await dialog.getByLabel("Name").fill("Cafe");
  await dialog.getByRole("button", { name: "Save to My library" }).click();
  await panel.getByLabel("Add a bundle").locator("option", { hasText: "Cafe" }).waitFor({ state: "attached" });
  const dev = society.people.find((person) => person.name === "Dev");
  assert.ok(dev);
  await select(page, dev.id);
  await page.locator("section[aria-label='Starting items']").waitFor();
  await page.locator("section[aria-label='Starting items']").getByRole("button", { name: "Add item", exact: true }).click();
  await page.getByRole("menuitem", { name: "phone" }).click();
  await page.locator("section[aria-label='Networks']").filter({ hasText: "Anywhere, with the phone" }).waitFor();
  await page.locator("#inspector").screenshot({ path: shot("agent-items.png") });
});
