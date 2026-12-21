// Pilot evidence for customizable adult bases (local only, not a test): the Almagro scene with four adults drawn
// three ways (authored character, procedural person look, custom base), close and street shots, frame timing,
// character bytes, the Appearance panel and a save and reload round trip.
// Usage: NOOPOLIS_PLAYWRIGHT=1 node scripts/character-pilot-probe.ts <out folder>
import { mkdirSync, writeFileSync } from "node:fs";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import type { Page } from "playwright-core";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const out = process.argv[2] ?? "pilot";
mkdirSync(out, { recursive: true });
const cast = { mara: "custom/woman", julian: "custom/man", lucia: "custom/woman", tomas: "custom/man", vale: "custom/woman", diego: "custom/man" } as const;
type Variant = "authored" | "procedural" | "custom";

function project(variant: Variant, minute: number): Society {
  const p = validateSociety(registryDocument("society/scene-covid-couple"));
  p.liveSession = { ...p.liveSession, startMinute: minute };
  for (const person of p.people) {
    const base = cast[person.id as keyof typeof cast];
    if (!base || variant === "authored") continue;
    if (variant === "procedural") delete person.character;
    else person.character = base;
  }
  return p;
}

async function frames(page: Page, seconds: number): Promise<{ fps: number; p95: number }> {
  return page.evaluate((s) => new Promise((done) => {
    const times: number[] = [];
    const start = performance.now();
    const tick = (t: number): void => { times.push(t); if (t - start < s * 1000) requestAnimationFrame(tick); else {
      const gaps = times.slice(1).map((v, i) => v - (times[i] ?? v)).sort((a, b) => a - b);
      done({ fps: Math.round(10 * (gaps.length / ((times.at(-1) ?? 0) - (times[0] ?? 0)) * 1000)) / 10, p95: Math.round(10 * (gaps[Math.floor(gaps.length * .95)] ?? 0)) / 10 });
    } };
    requestAnimationFrame(tick);
  }), seconds);
}

const browser = await launchChrome(), site = await serveDist(), report: Record<string, unknown> = {};
async function shoot(variant: Variant, minute: number, who: string, label: string, zoomOut: number): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } }), errors: string[] = [], files = new Map<string, number>();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("requestfinished", (r) => { if (/\.glb$/.test(r.url())) void r.sizes().then((s) => files.set(r.url().split("/").pop() ?? "", s.responseBodySize)); });
  const p = project(variant, minute);
  await openWithWorkspace(page, site.origin + "canvas/?project=" + p.id + "&quality=high#world", { ...emptyWorkspace(), active: p.id, societies: [p] }, {}, {});
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 180000 });
  await page.getByRole("button", { name: "Find a place" }).click();
  await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill(p.people.find((x) => x.id === who)?.name ?? who);
  await page.locator(`.place-finder-result[data-type='agent'][data-place-id='${who}']`).click();
  if (variant !== "procedural") await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["drawnCharacters"]) >= 1, undefined, { timeout: 120000 });
  await page.getByRole("button", { name: /^Follow/ }).first().click();
  await page.evaluate(() => new Promise((d) => setTimeout(d, 3000)));
  const pause = page.getByRole("button", { name: /^Pause/ });
  if (await pause.count()) await pause.first().click();
  for (let i = 0; i < Math.abs(zoomOut); i++) { await page.mouse.move(800, 560); await page.mouse.wheel(0, zoomOut > 0 ? 240 : -240); await page.evaluate(() => new Promise(requestAnimationFrame)); }
  await page.evaluate(() => new Promise((d) => setTimeout(d, 2500)));
  const name = `${variant}-${label}`;
  await page.locator(".orbit-pane").screenshot({ path: `${out}/${name}.png` });
  const timing = await frames(page, 5);
  const drawn = await page.locator(".orbit-pane").getAttribute("data-drawn-characters");
  report[name] = { ...timing, drawn, files: Object.fromEntries(files), bytes: [...files.values()].reduce((a, b) => a + b, 0), errors };
  console.log(name, JSON.stringify(report[name]));
  if (process.env["PANEL"] && variant === "custom" && who === "mara") await panel(page, name);
  await page.close();
  return page;
}

// The Appearance panel: previews drawn, one face and one body slider moved and saved, then the page reloaded and
// the same values and preview pixels read back.
async function panel(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: /^Configure/ }).first().click();
  await page.getByRole("button", { name: /^Appearance/ }).first().click();
  const face = page.locator("canvas.custom-look-face[data-portrait='drawn']");
  await face.waitFor({ timeout: 60000 });
  await page.screenshot({ path: `${out}/${name}-appearance.png` });
  const pixels = async (): Promise<string> => page.evaluate(async () => {
    const c = document.querySelector<HTMLCanvasElement>("canvas.custom-look-face");
    const data = c?.getContext("2d")?.getImageData(0, 0, c.width, c.height).data ?? new Uint8ClampedArray();
    const digest = await crypto.subtle.digest("SHA-256", data);
    return [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
  });
  const seeded = await pixels();
  await page.locator("#agent-face-jaw").fill("0.9");
  await page.locator("#agent-body-hips").fill("-0.6");
  await page.locator("#agent-look-cut").selectOption("ponytail01");
  await page.waitForFunction(() => document.querySelector<HTMLCanvasElement>("canvas.custom-look-face")?.dataset["portrait"] === "drawn");
  await page.evaluate(() => new Promise((d) => setTimeout(d, 1500)));
  const edited = await pixels();
  await page.screenshot({ path: `${out}/${name}-appearance-edited.png` });
  const saved = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => /workspace/i.test(k)).map(([, v]) => v.length));
  await page.reload();
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 180000 });
  const values = { jaw: "", hips: "", cut: "", after: "" };
  if (!(await page.locator("#agent-face-jaw").count())) {
    await page.getByRole("button", { name: "Find a place" }).click();
    await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill("Mara");
    await page.locator(".place-finder-result[data-type='agent'][data-place-id='mara']").click();
    await page.getByRole("button", { name: /^Configure/ }).first().click();
    await page.getByRole("button", { name: /^Appearance/ }).first().click();
  }
  await face.waitFor({ timeout: 60000 });
  await page.evaluate(() => new Promise((d) => setTimeout(d, 1500)));
  values.jaw = await page.locator("#agent-face-jaw").inputValue();
  values.hips = await page.locator("#agent-body-hips").inputValue();
  values.cut = await page.locator("#agent-look-cut").inputValue();
  values.after = await pixels();
  report["save-reload"] = { seeded, edited, saved, ...values, samePixels: values.after === edited };
  console.log("save-reload", JSON.stringify(report["save-reload"]));
}

const only = process.argv[3];
for (const variant of (only ? [only] : ["authored", "procedural", "custom"]) as Variant[]) {
  await shoot(variant, 9 * 60 + 30, "mara", "close-mara-0930", -9);
  await shoot(variant, 9 * 60 + 26, "lucia", "street-lucia-0926", -3);
}
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
await browser.close();
await site.close();
