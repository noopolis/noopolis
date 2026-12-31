// Each agent's mind from its profile, in the built app: a mechanical body, a mechanical body with a narrator
// voice and an LLM agent on a fake model stream, run together in headless Chrome.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { emptyWorkspace, setPhone, validateSociety, type Society } from "@noopolis/model";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { driver, launchChrome } from "./chrome-driver.ts";
import { registerArgs } from "./society-memory.ts";
import { openPlaceFinder } from "./place-finder-driver.ts";
import { openPersonSection, type PersonSection } from "./sheet-driver.ts";
import { openWithWorkspace, technicalDetails, testProviders } from "./workspace-driver.ts";

const KEY = "sk-test-secret-do-not-log";
const MARKET = "east-market";
// A fresh folder per run: a fixed /tmp name collides with other users of a shared runner.
const SHOTS = process.env.NOOPOLIS_SHOTS ?? mkdtempSync(path.join(tmpdir(), "noopolis-mind-shots-"));
const shot = (name: string): string => path.join(SHOTS, name);

async function society(): Promise<Society> {
  const { registryDocument } = await import("../src/simulation/catalog/index.ts");
  const loaded = validateSociety(registryDocument("skin/metropolis"));
  loaded.liveSession = { ...loaded.liveSession, speed: 30 };
  return loaded;
}

async function open(page: Page, project: Society): Promise<void> {
  const url = new URL("../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] }, {}, { ...testProviders(KEY), ...technicalDetails });
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
}

const openTab = (page: Page, id: PersonSection): Promise<void> => openPersonSection(page, id);

async function profile(page: Page, id: string, name: string): Promise<void> {
  await openPlaceFinder(page);
  await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill(name);
  await page.locator(".place-finder-result[data-type='agent'][data-place-id='" + id + "']").click();
  await page.locator("#inspector[data-entity='" + id + "']").waitFor();
  await openTab(page, "memory");
  await page.locator("section[aria-label='Mind of " + name + "']").waitFor({ timeout: 60000 });
}

test("profiles set each agent's body and voice, and show its messages and memories", { skip: !driver, timeout: 420000 }, async (t) => {
  const project = await society();
  const [plain, narrated, thinker] = project.people;
  assert.ok(plain && narrated && thinker);
  // The two residents can be out of earshot. Exercise the actual phone transport,
  // so the contact assertion below does not depend on overhearing an invitation.
  setPhone(plain, true);
  setPhone(thinker, true);
  const noted = "Asked " + plain.name + " to meet at East Market.";
  const invite = { on: "phone", to: plain.name, text: "Hi, meet me at East Market?" };
  const steps = ["say " + JSON.stringify(invite), "memory_register " + JSON.stringify(registerArgs(noted)), 'go {"to":"East Market"}'];
  thinker.instructions = [thinker.instructions, "Script: " + steps.join(" | ")].filter(Boolean).join("\n");
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await open(page, project);

  await profile(page, plain.id, plain.name);
  await page.getByRole("combobox", { name: "Rules" }).selectOption("stochastic");
  await profile(page, narrated.id, narrated.name);
  await page.getByRole("switch", { name: "Narrator" }).click();
  await page.locator(".mind-profile[data-mind-voice='narrator']").waitFor();
  await profile(page, thinker.id, thinker.name);
  // Every catalog resident starts as a mechanical NPC with no exported agent; promoting it gives it Daimon.
  await page.locator(".mind-profile[data-mind-body='mechanical']").waitFor();
  await page.getByRole("tab", { name: "LLM agent" }).click();
  await page.locator(".mind-profile[data-mind-body='llm']").waitFor();
  assert.equal(await page.locator("#inspector [data-runtime]").getAttribute("data-runtime"), "daimon");
  // A model body thinks only on a model picked for it here; until then its profile says so plainly.
  await page.locator("#inspector [data-needs-model]").waitFor();
  // Minds wake whenever the session plays, so pause first: the run under test is the one after the reload.
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  // Leave the thinker unconfigured while the narrator speaks, so the trip cannot finish offscreen.
  await page.reload();
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
  // The saved session opens paused.
  await page.getByRole("button", { name: "Play live simulation" }).waitFor();
  // The narrator speaks only when the action changes. Follow before the first wake so a slow
  // visit to the market cannot outlast the line or leave us waiting through the same long trip.
  await profile(page, narrated.id, narrated.name);
  await page.locator(".mind-profile[data-mind-voice='narrator']").waitFor();
  await openTab(page, "overview");
  await page.getByRole("complementary", { name: "Inspector" }).getByRole("button", { name: "Follow " + narrated.name }).click();
  await page.locator(`.orbit-pane[data-following="${narrated.id}"][data-follow-at]:not([data-camera-transition])`).waitFor();
  await page.getByRole("button", { name: "Play live simulation" }).click();
  const bubble = page.locator(".city-speech-bubble:not(.is-sign)[data-speech-agent='" + narrated.id + "'] .city-speech-text");
  await bubble.first().waitFor({ timeout: 60000 });
  assert.match(await bubble.first().innerText(), /^At \d\d:\d\d Tomas (stays at|walks from|keeps walking to) [A-Z][^,.]+\.$/);
  const clipped = await bubble.first().evaluate((el) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight);
  assert.equal(clipped, false);
  assert.equal(await page.locator(".city-speech-bubble[data-speech-agent='" + plain.id + "']").count(), 0);
  await page.waitForFunction((id) => {
    const line = document.querySelector(".city-speech-bubble[data-speech-agent='" + id + "']")?.getBoundingClientRect();
    const hud = document.querySelector(".world-hud")?.getBoundingClientRect();
    return !!line && (!hud || line.left >= hud.right || line.top >= hud.bottom);
  }, narrated.id, { timeout: 30000 });
  await page.screenshot({ path: shot("mind-city-narrator-1280.png"), animations: "disabled" });

  await page.getByRole("button", { name: "Pause live simulation" }).click();
  await page.locator('.live-dock[aria-busy="false"]').getByRole("button", { name: "Play live simulation" }).waitFor();

  // Reset the session before the thinker’s first decision so the whole walk is visible.
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.getByRole("button", { name: "Reset session", exact: true }).click();
  await page.getByRole("dialog", { name: "Reset session?" }).getByRole("button", { name: "Reset session" }).click();
  await page.locator('.orbit-pane[data-live-tick="0"]').waitFor({ timeout: 30000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
  await page.getByRole("button", { name: "Close session panel" }).click();

  await profile(page, thinker.id, thinker.name);
  await page.locator(".mind-profile[data-mind-body='llm']").waitFor();
  await page.locator("#mind-model").selectOption("faux/faux-1");
  await page.locator("#inspector [data-needs-model]").waitFor({ state: "detached" });
  // Reload the saved choice before the first decision.
  await page.reload();
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
  // The saved session opens paused.
  await page.getByRole("button", { name: "Play live simulation" }).waitFor();
  await profile(page, thinker.id, thinker.name);
  await page.locator(".mind-profile[data-mind-body='llm']").waitFor();
  await openTab(page, "live");
  const now = page.locator("#inspector [data-mind-now]");
  const before = Number(await page.locator(".orbit-pane").getAttribute("data-live-tick"));
  await page.getByRole("button", { name: "Play live simulation" }).click();

  // The LLM agent decided to walk to the market: its own walker leaves home, moves on over ticks and arrives.
  await now.and(page.locator("[data-to='" + MARKET + "']")).waitFor({ timeout: 150000 }).catch(async (error: unknown) => {
    throw Error(String(error) + " " + await now.evaluate((el) => el.outerHTML) + " " + await page.locator(".live-dock").evaluate((el) => JSON.stringify(el.dataset)));
  });
  const read = async () => ({ tick: Number(await now.getAttribute("data-tick")), place: await now.getAttribute("data-place"), progress: Number(await now.getAttribute("data-progress") || 0) });
  const leaving = await read();
  assert.equal(leaving.place, "");
  await page.getByRole("complementary", { name: "Inspector" }).getByRole("button", { name: "Follow " + thinker.name }).click();
  await page.waitForFunction((start) => {
    const el = document.querySelector<HTMLElement>("#inspector [data-mind-now]");
    return Number(el?.dataset["progress"] || 0) >= 0.5 && Number(el?.dataset["tick"]) > start.tick;
  }, leaving, { timeout: 120000 });
  const walking = await read();
  assert.ok(walking.tick > leaving.tick && walking.progress > leaving.progress, JSON.stringify([leaving, walking]));
  await page.screenshot({ path: shot("mind-llm-walking-1280.png"), animations: "disabled" });
  await now.and(page.locator("[data-place='" + MARKET + "']")).waitFor({ timeout: 180000 });
  assert.ok(Number(await now.getAttribute("data-tick")) > walking.tick);

  // The minds' lines show in the session activity.
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.locator("[data-mind-lines]", { hasText: "“" }).waitFor({ timeout: 60000 });
  await page.getByRole("button", { name: "Close session panel" }).click();

  // The LLM agent's message and the contact it talked to, from the in-browser Moltnet.
  await openTab(page, "talk");
  await page.locator("#inspector [data-mind-messages]", { hasText: "meet me at East Market" }).waitFor({ timeout: 60000 });
  await page.locator("#inspector [data-mind-contacts]", { hasText: plain.name }).waitFor();
  await openTab(page, "memories");
  await page.locator(".mind-memory", { hasText: noted }).waitFor({ timeout: 60000 });
  await page.screenshot({ path: shot("mind-profile-1280.png"), animations: "disabled" });

  // The city never waited: ticks moved while the mind ran.
  const after = Number(await page.locator(".orbit-pane").getAttribute("data-live-tick"));
  assert.ok(after > before, before + " -> " + after);

  // A memory edited in the profile goes through Daimon's memory tools into Mneme's IndexedDB ledger.
  const edited = "Asked " + plain.name + " to meet at North Bakery.";
  await page.getByRole("button", { name: "Edit memory: " + noted }).click();
  await page.getByRole("textbox", { name: "Edit memory: " + noted }).fill(edited);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Edit memory: " + edited }).waitFor({ timeout: 30000 }).catch(async (error: unknown) => {
    throw Error(String(error) + " " + await page.locator("#inspector").innerText());
  });
  assert.equal(await page.locator(".mind-memory", { hasText: noted }).count(), 0);
  const editedId = await page.locator(".mind-memory", { hasText: edited }).getAttribute("data-memory-id");
  assert.ok(editedId);
  // After a reload the minds wake again (the fake model's first wake notes the meeting anew); the edit itself stays.
  await page.reload();
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
  await profile(page, thinker.id, thinker.name);
  await openTab(page, "memories");
  await page.locator(".mind-memory[data-memory-id='" + editedId + "']", { hasText: edited }).waitFor({ timeout: 30000 });
  await openTab(page, "memory");
  assert.equal(await page.locator(".mind-profile").getAttribute("data-mind-body"), "llm");

  const leaked = await page.evaluate((secret) => (Object.keys(localStorage).filter((name) => name !== "noopolis-providers").map((name) => localStorage.getItem(name)).join() + JSON.stringify(sessionStorage) + location.href + document.body.innerText).includes(secret), KEY);
  assert.equal(leaked, false);
});

test("the mind profile fits a phone", { skip: !driver, timeout: 180000 }, async (t) => {
  const project = await society();
  const thinker = project.people[2];
  assert.ok(thinker);
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await open(page, project);
  await profile(page, thinker.id, thinker.name);
  await page.getByRole("tab", { name: "LLM agent" }).click();
  await page.getByRole("switch", { name: "Narrator" }).click();
  await page.locator(".mind-profile[data-mind-voice='narrator'][data-mind-body='llm'] .ui-switch[data-checked]").waitFor();
  const box = await page.locator(".mind-profile").boundingBox();
  assert.ok(box && box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(wide <= 390, String(wide));
  await page.screenshot({ path: shot("mind-profile-390.png"), animations: "disabled" });
});
