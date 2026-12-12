// The Phone tab in the built app, on the Covid 2020 couple in Almagro: the tab mirrors the screen of the phone the
// person holds in the world (the same state paints both), its Chats open a group and a 1:1 thread, its Agora and
// Profile show painted posts with answers and reach, and every section passes axe-core. NOOPOLIS_SHOTS=<folder> saves the shots.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { phoneActivity, phoneScreen, screenPictureKey } from "../../worlds/contract/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace, testProviders } from "../../../scripts/workspace-driver.ts";

const app = new URL("../../../dist/offline.html", import.meta.url);
const axeSource = readFile(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const shots = process.env["NOOPOLIS_SHOTS"];
const HOME = "home-mara-julian";

interface AxeViolation { id: string; impact: string; nodes: string[] }
interface Axe { run(context: object, options: object): Promise<{ violations: { id: string; impact: string | null; nodes: { target: unknown[] }[] }[] }> }

async function axeViolations(page: Page): Promise<AxeViolation[]> {
  await page.evaluate(() => document.fonts.ready);
  if (!await page.evaluate(() => "axe" in window)) await page.addScriptTag({ content: await axeSource });
  return page.evaluate(async (): Promise<AxeViolation[]> => {
    const axe = (window as Window & { axe?: Axe }).axe;
    if (!axe) throw Error("axe-core did not load");
    const result = await axe.run(
      { include: [["#inspector"]] },
      { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } },
    );
    return result.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => ({ id: v.id, impact: v.impact ?? "", nodes: v.nodes.map((n) => n.target.join(" ")) }));
  });
}

async function shot(page: Page, name: string, inspectorOnly = false): Promise<void> {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  const path = join(shots, name + ".png");
  await (inspectorOnly ? page.locator("#inspector").screenshot({ path }) : page.screenshot({ path }));
}

const phoneSection = (page: Page, name: string): Promise<void> => page.getByRole("tablist", { name: "Phone sections" }).getByRole("tab", { name }).click();

// Follows a person and waits for the camera to land on them.
async function follow(page: Page, name: string): Promise<void> {
  const button = page.locator("#inspector").getByRole("button", { name: "Follow " + name });
  if (await button.count()) await button.click();
  const pane = page.locator(".orbit-pane[data-following]").first();
  await pane.waitFor();
  await pane.and(page.locator("[data-camera-transition]")).waitFor({ timeout: 3000 }).catch(() => undefined);
  await page.locator(".orbit-pane[data-following]:not([data-camera-transition])").first().waitFor();
}

// Zooms in a little at a person's feet and saves the view around them.
async function closeUp(page: Page, id: string, name: string): Promise<void> {
  const tag = page.locator(`[data-orbit-id='${id}']`).first();
  const feet = async (): Promise<{ x: number; y: number }> => {
    const box = await tag.boundingBox();
    assert.ok(box, id + " has a name tag in the world");
    return { x: box.x + box.width / 2, y: box.y + box.height + 30 };
  };
  for (let i = 0; i < 5; i++) {
    const { x, y } = await feet();
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -200);
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  }
  const { x, y } = await feet();
  await page.mouse.move(5, 450);
  if (shots) await page.screenshot({ path: join(shots, name + ".png"), clip: { x: Math.max(0, x - 260), y: Math.max(0, y - 200), width: 520, height: 400 } });
}

// Opens the couple's day at `minute`, lets a few ticks play so the phone is live, and opens `person`'s Phone tab.
async function openPhone(browser: Browser, project: Society, person: string, minute: number): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const scene = { ...project, liveSession: { ...project.liveSession, startMinute: minute } };
  const url = new URL(app);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", scene.id);
  url.hash = "world";
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: scene.id, societies: [scene] }, {}, testProviders());
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 120000 });
  await page.getByRole("button", { name: "Find a place" }).click();
  await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill(person);
  await page.locator(`.place-finder-result[data-type='agent'][data-place-id='${person.toLowerCase()}']`).click();
  await page.locator(`#inspector[data-entity='${person.toLowerCase()}']`).waitFor();
  await page.locator("#inspector button[data-action='tab'][data-id='phone']").click();
  await page.locator(".phone-mirror").waitFor();
  // The scene plays on its own: wait for two live ticks, then pause so the phone holds still for the checks.
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".phone-mirror")?.dataset["tick"]) >= 2, undefined, { timeout: 60000 });
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  await page.getByRole("button", { name: "Play live simulation" }).waitFor();
  return page;
}

// The screen the world paints on the phone in this person's hand at the minute the tab shows.
async function worldScreen(page: Page, project: Society, id: string): Promise<string> {
  const minute = Number(await page.locator(".phone-mirror").getAttribute("data-minute"));
  const person = project.people.find((p) => p.id === id);
  assert.ok(person, id + " lives in the scene");
  return screenPictureKey(phoneScreen(project, person, phoneActivity(project, id, HOME, minute), minute));
}

test("the Phone tab mirrors the held phone and browses Moltnet chats, the Agora and the profile", { skip: !driver, timeout: 400000 }, async (t) => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());

  // Julián scrolls the building group over breakfast: phone in hand, the tab shows the same thread.
  let page = await openPhone(browser, project, "Julian", 9 * 60);
  let mirror = page.locator(".phone-mirror");
  assert.equal(await mirror.getAttribute("data-hold"), "hand", "Julián holds his phone after 09:00");
  assert.equal(await mirror.getAttribute("data-view"), "thread");
  assert.equal(await mirror.getAttribute("data-screen"), await worldScreen(page, project, "julian"), "tab and world paint one screen");
  await follow(page, "Julián");
  await shot(page, "01-julian-holds-phone-world");
  await closeUp(page, "julian", "02-julian-holds-phone-close");
  assert.deepEqual(await axeViolations(page), [], "Screen passes axe-core");

  // Chats: the building group, with neighbours talking.
  await phoneSection(page, "Chats");
  await page.locator(".moltnet-rooms").waitFor();
  assert.deepEqual(await axeViolations(page), [], "Chats list passes axe-core");
  await page.locator(".moltnet-room[data-kind='room'][data-room^='building-']").click();
  await page.locator(".moltnet-thread[data-room^='building-'] .moltnet-messages li").first().waitFor();
  assert.ok(await page.locator(".moltnet-thread .moltnet-from").count() >= 2, "the building group has neighbours talking");
  assert.deepEqual(await axeViolations(page), [], "Group thread passes axe-core");
  await shot(page, "03-chats-group-building", true);

  // Mara on a call after lunch: phone at her ear, the tab shows the call.
  await page.close();
  page = await openPhone(browser, project, "Mara", 13 * 60 + 40);
  mirror = page.locator(".phone-mirror");
  assert.equal(await mirror.getAttribute("data-hold"), "ear",
    `Mara is on a call after 13:40 (${await mirror.getAttribute("data-minute")}: ${await page.locator(".phone-now").innerText()})`);
  assert.equal(await mirror.getAttribute("data-view"), "call");
  assert.equal(await mirror.getAttribute("data-screen"), await worldScreen(page, project, "mara"), "tab and world paint one screen");
  await follow(page, "Mara");
  await shot(page, "04-mara-call-world");
  await closeUp(page, "mara", "05-mara-call-close");

  // Mara on the sofa at 20:00, writing to Julián: the mirror shows their 1:1 thread, which opens in Chats.
  await page.close();
  page = await openPhone(browser, project, "Mara", 20 * 60);
  mirror = page.locator(".phone-mirror");
  assert.equal(await mirror.getAttribute("data-room"), "julian--mara", "Mara's screen shows her thread with Julián");
  assert.equal(await mirror.getAttribute("data-screen"), await worldScreen(page, project, "mara"), "tab and world paint one screen");
  await follow(page, "Mara");
  await shot(page, "06-mara-sofa-thread-world");
  await page.getByRole("button", { name: "Open this chat" }).click();
  await page.locator(".moltnet-thread[data-room='julian--mara'] .moltnet-messages li").first().waitFor();
  assert.deepEqual(await axeViolations(page), [], "1:1 thread passes axe-core");
  await shot(page, "07-chats-one-to-one", true);
  await page.getByRole("button", { name: "All chats" }).click();
  await page.locator(".moltnet-rooms").waitFor();
  await shot(page, "08-chats-list", true);

  // Agora and Profile: the public square's painted posts (never photos), each with its reach.
  await phoneSection(page, "Agora");
  await page.locator(".moltnet-agora .moltnet-post canvas").first().waitFor();
  assert.match(await page.locator(".moltnet-agora .moltnet-reach").first().innerText(), /^Seen by \d+ /);
  assert.deepEqual(await axeViolations(page), [], "Agora passes axe-core");
  await shot(page, "09-agora", true);
  const moment = page.locator(".moltnet-moments button").first();
  if (await moment.count()) {
    await moment.focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("moltnet-post")), true, "a Moment brings its post to focus");
  }
  await phoneSection(page, "Profile");
  await page.locator(".moltnet-profile").waitFor();
  assert.deepEqual(await axeViolations(page), [], "Profile passes axe-core");
  await shot(page, "10-profile", true);
});
