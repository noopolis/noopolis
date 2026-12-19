// Pilot evidence (local only, not a test): one fictional adult drawn before (the procedural person look) and after
// (a customizable base) at the same tick, pose, light, camera and zoom. Both views run the same steps: the clock
// played to an exact tick and paused, the camera following the person, the same wheel notches.
// Usage: NOOPOLIS_PLAYWRIGHT=playwright-core node scripts/character-matched-probe.ts <out folder> [person] [base]
import { mkdirSync, writeFileSync } from "node:fs";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import type { Page } from "playwright-core";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { playToTick } from "./time-driver.ts";
import { captureWorld } from "./world-capture-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const out = process.argv[2] ?? "matched", who = process.argv[3] ?? "nico", base = process.argv[4] ?? "custom/man";
mkdirSync(out, { recursive: true });
type Variant = "before" | "after";
interface Shot { label: string; minute: number; tick: number; notches: number; dpr?: number }
const shots: Shot[] = [
  { label: "room", minute: 7 * 60 + 10, tick: 4, notches: 0 },
  { label: "close", minute: 7 * 60 + 10, tick: 4, notches: -10, dpr: 3 },
  { label: "street", minute: 7 * 60 + 41, tick: 5, notches: -2 },
];

function project(variant: Variant, minute: number): Society {
  const p = validateSociety(registryDocument("society/scene-covid-couple"));
  p.liveSession = { ...p.liveSession, startMinute: minute };
  const person = p.people.find((x) => x.id === who);
  if (!person) throw Error("No person " + who);
  if (variant === "before") delete person.character;
  else person.character = base;
  if (variant === "after" && process.env["NEUTRAL"]) person.appearance = { ...person.appearance, face: { width: 0, length: 0, jaw: 0, chin: 0, cheeks: 0, nose: 0, noseWidth: 0, eyes: 0, brows: 0, lips: 0, identity: Array.from({ length: 12 }, () => 0) }, ...(process.env["NEUTRAL"] === "2" && { body: { height: 0, shoulders: 0, chest: 0, waist: 0, hips: 0, legs: 0, arms: 0, build: 0 } }) };
  return p;
}

const browser = await launchChrome(), site = await serveDist(), report: Record<string, unknown> = {};
const wait = (page: Page, ms: number): Promise<unknown> => page.evaluate((t) => new Promise((d) => setTimeout(d, t)), ms);
const pane = (page: Page) => page.locator(".orbit-pane");
const drawn = (page: Page): Promise<number> => pane(page).evaluate((el: HTMLElement) => Number(el.dataset["drawnCharacters"] ?? 0));

async function take(variant: Variant, shot: Shot): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: shot.dpr ?? 1 }), errors: string[] = [], files: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("requestfinished", (r) => { if (/\.glb$/.test(r.url())) files.push(r.url().split("/").pop() ?? ""); });
  await page.clock.install();
  const p = project(variant, shot.minute);
  await openWithWorkspace(page, site.origin + "canvas/?project=" + p.id + "&quality=high#world", { ...emptyWorkspace(), active: p.id, societies: [p] }, {}, {});
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 180000 });
  const dismiss = page.getByRole("button", { name: "Dismiss" });
  if (await dismiss.count()) await dismiss.first().click();
  const running = page.getByRole("button", { name: "Pause live simulation" });
  if (await running.count()) await running.click();
  await playToTick(page, shot.tick, 20000);
  await page.getByRole("button", { name: "Find a place" }).click();
  await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill(who);
  await page.locator(`.place-finder-result[data-type='agent'][data-place-id='${who}']`).click();
  await page.getByRole("button", { name: /^Follow/ }).first().click();
  await wait(page, 2500);
  for (let i = 0; i < Math.abs(shot.notches); i++) { await page.mouse.move(800, 560); await page.mouse.wheel(0, shot.notches > 0 ? 240 : -240); await page.evaluate(() => new Promise(requestAnimationFrame)); }
  // A paused view draws only on change: hover moves keep it drawing while files come in and the camera settles.
  for (let i = 0; i < 10 || (variant === "after" && i < 120 && await drawn(page) < 1); i++) { await page.mouse.move(1590 - (i % 2), 990); await wait(page, 400); }
  if (variant === "after" && await drawn(page) < 1) errors.push("no character drawn");
  const close = page.getByRole("button", { name: "Close inspector" });
  if (await close.count()) await close.first().click();
  for (let i = 0; i < 4; i++) { await page.mouse.move(1590 - (i % 2), 990); await wait(page, 300); }
  const name = `${variant}-${shot.label}`;
  await captureWorld(page, { world: `${out}/${name}.png` });
  if (shot.dpr) await face(page, name);
  const state = await pane(page).evaluate((el: HTMLElement) => ({ tick: el.dataset["liveTick"], camera: el.dataset["camera"], drawn: el.dataset["drawnCharacters"] }));
  report[name] = { ...state, files, errors };
  console.log(name, JSON.stringify(report[name]));
  await page.close();
}

// The face crop (around the person's label) and the Appearance panel's portrait of the same person.
async function face(page: Page, name: string): Promise<void> {
  const label = await page.locator(".orbit-pane").getByText("Nico Costa", { exact: true }).first().boundingBox();
  if (label) await page.screenshot({ path: `${out}/${name}-face.png`, clip: { x: label.x + label.width / 2 - 70, y: label.y + 10, width: 140, height: 120 } });
  await page.getByRole("button", { name: "Find a place" }).click();
  await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill(who);
  await page.locator(`.place-finder-result[data-type='agent'][data-place-id='${who}']`).click();
  await page.getByRole("button", { name: /^Configure/ }).first().click();
  await page.getByRole("button", { name: /^Appearance/ }).first().click();
  const portrait = page.locator("canvas.custom-look-face[data-portrait='drawn']");
  if (await portrait.count() || name.startsWith("after")) { await portrait.waitFor({ timeout: 60000 }); await portrait.screenshot({ path: `${out}/${name}-portrait.png` }); }
  await page.screenshot({ path: `${out}/${name}-appearance.png` });
}

for (const shot of shots.filter((s) => !process.env["ONLY"] || s.label === process.env["ONLY"]))
  for (const variant of ["before", "after"] as Variant[]) await take(variant, shot);
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
await browser.close();
await site.close();
