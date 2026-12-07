import { choosePlace } from "../../../../../scripts/place-finder-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";
import { wheelUntil } from "../../../../../scripts/time-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, STORAGE } from "@noopolis/model";
import { registryWorld } from "../../../../simulation/catalog/index.ts";
import { driver, launchChrome as launch } from "../../../../../scripts/chrome-driver.ts";
// The browser side of the wheel test: the canvas's context, kept to see it was never replaced.
declare global {
  var worldContext: RenderingContext | null | undefined;
  var lostWorld: boolean | undefined;
}
// What the editor saves of a project, as far as the trip check reads it.
interface Saved { societies: { people: { id: string; trips: { mode: string }[] }[] }[] }
test("the same Roman canvas takes the camera through two cities, a household's stairs and a resident's workplace",
  { skip: !driver, timeout: 30000 }, async (t) => {
    const project = registryWorld("society/roman-empire");
    const browser = await launch();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 }, reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const url = new URL("../../../../../dist/offline.html?page=canvas&project=roman-empire#roman-empire", import.meta.url);
    await page.context().setOffline(true);
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });

    const roman = page.locator('.orbit-pane[data-skin="roman-empire"]');
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await roman.waitFor();
    const canvas = await roman.locator("#orbit").elementHandle();
    assert.ok(canvas);
    const zoomPercent = async (): Promise<number> => parseInt((await page.locator("[data-zoom]").textContent()) ?? "");
    const sameWorld = () => canvas.evaluate(el => el.isConnected && el === document.querySelector("#orbit"));
    const focus = (id: string) => page.locator('.orbit-pane[data-skin="roman-empire"][data-city-scope="' + id + '"]').waitFor();
    await button("Zoom in").click();
    assert.notEqual(await page.locator("[data-zoom]").textContent(), "100%");
    await button("Latium").click();
    await page.getByRole("heading", { name: "Latium", exact: true }).waitFor();
    await choosePlace(page, "stylus-02");
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "stylus-02");
    await focus("rome-household");
    await button("Back to Rome").click();
    await focus("rome");
    await roman.getByRole("button", { name: "Back to Latium" }).click();
    await button("Ostia").click();
    await focus("ostia");
    const cityZoom = await zoomPercent();
    assert.ok(cityZoom > 100);
    assert.ok(await sameWorld());
    const resident = roman.getByRole("button", { name: "Inspect MODIUS-04", exact: true });
    await choosePlace(roman, "ostia-household");
    await resident.waitFor();
    assert.ok(await zoomPercent() > cityZoom);
    assert.equal(await resident.getAttribute("aria-description"), "Hand mill");
    await button("Take stairs up").click();
    assert.equal(await roman.getByLabel("Building floor").inputValue(), "1");
    assert.ok((await roman.locator(".city-room").allTextContents()).includes("Bedroom"));
    assert.ok(await sameWorld());
    await button("Go down one floor").click();
    assert.equal(await resident.getAttribute("aria-description"), "Hand mill");
    await choosePlace(roman, "ostia-workplace");
    const station = roman.locator('.city-resident[data-orbit-id="modius-04"]');
    await station.waitFor({ state: "attached" });
    assert.equal(await station.getAttribute("aria-description"), "Grain measure");
    assert.equal(await station.isVisible(), false, "the agent is still at the household hand mill");
    assert.ok(await sameWorld());
    await choosePlace(roman, "modius-04");
    await focus("ostia-household");
    await button("Routine").click();
    await button("Add daily trip").click();
    const transport = page.getByLabel("Transport", { exact: true });
    assert.equal(await transport.inputValue(), "Walk");
    await page.getByLabel("From", { exact: true }).fill("Harbor Granary");
    await page.getByLabel("To", { exact: true }).fill("Rome");
    await transport.selectOption("Boat");
    await button("Add trip").click();
    const trip = page.locator("#inspector .trip-row");
    await trip.click();
    assert.equal(await transport.inputValue(), "Boat");
    await transport.selectOption("Cart");
    await button("Save trip").click();
    await page.reload();
    await focus("ostia-household");
    const saved = await page.evaluate((key): Saved => JSON.parse(localStorage.getItem(key) ?? "{}"), STORAGE);
    assert.equal(saved.societies[0]?.people.find(p => p.id === "modius-04")?.trips[0]?.mode, "Cart");
    assert.deepEqual(errors, []);
  });

test("wheel zoom keeps buildings closed until clicked and Escape closes the interior without a screen handoff",
  { skip: !driver, timeout: 35000 }, async t => {
    const browser = await launch();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1060, height: 790 }, reducedMotion: "reduce" });
    await page.context().setOffline(true);
    await page.goto(new URL("../../../../../dist/offline.html?page=library&skin=roman-empire", import.meta.url).href);
    const world = page.getByRole("dialog", { name: "Roman Empire" });
    const pane = world.locator(".orbit-pane"), canvas = await world.locator("#orbit").elementHandle();
    assert.ok(canvas);
    await canvas.evaluate(el => {
      if (!(el instanceof HTMLCanvasElement)) return;
      window.worldContext = el.getContext("webgl2") || el.getContext("2d");
      el.addEventListener("webglcontextlost", () => { window.lostWorld = true; });
    });
    const address = page.url();
    await world.getByRole("button", { name: "Ostia", exact: true }).hover();
    const home = world.getByRole("button", { name: "Open House of the Claudii", exact: true });
    await wheelUntil(page, -200, () => home.isVisible(), 65);
    const label = await home.boundingBox();
    assert.ok(label);
    const hitX = label.x + label.width / 2, hitY = label.y + label.height * .82;
    await page.mouse.move(hitX, hitY);
    await wheelUntil(page, -200, async () => parseInt((await world.locator("[data-zoom]").textContent()) ?? "0") >= 600, 35);
    assert.equal(await pane.getAttribute("data-cutaway"), "");
    assert.equal(await pane.getAttribute("data-cut-depth"), "0");
    const zoomed = await home.boundingBox();
    assert.ok(zoomed);
    await page.mouse.click(zoomed.x + zoomed.width / 2, zoomed.y + zoomed.height + 8);
    assert.equal(await pane.getAttribute("data-cutaway"), "@apartments/ostia-household");
    assert.equal(await pane.getAttribute("data-cut-depth"), "1");
    await world.getByRole("button", { name: "Go up one floor" }).click();
    assert.ok((await world.locator(".city-room").allTextContents()).includes("Bedroom"));
    await page.keyboard.press("Escape");
    assert.equal(await pane.getAttribute("data-cutaway"), "");
    assert.equal(await pane.getAttribute("data-cut-depth"), "0");
    const floor = await world.locator(".orbit-space").boundingBox();
    assert.ok(floor);
    await page.mouse.move(floor.x + floor.width / 2, floor.y + floor.height / 2);
    await wheelUntil(page, 200, () => world.getByRole("button", { name: "Ostia", exact: true }).isVisible(), 95);
    await world.getByRole("button", { name: "Ostia", exact: true }).waitFor();
    assert.equal(await pane.getAttribute("data-cut-depth"), "0");
    assert.equal(page.url(), address);
    assert.ok(await canvas.evaluate(el => el === document.querySelector("dialog #orbit") && el instanceof HTMLCanvasElement &&
      !!window.worldContext && !window.lostWorld && (el.getContext("webgl2") || el.getContext("2d")) === window.worldContext));
  });

test("leaving the upper floor closes its roof progressively as the camera flies back to Ostia",
  { skip: !driver, timeout: 30000 }, async t => {
    const browser = await launch();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, reducedMotion: "reduce" });
    await page.context().setOffline(true);
    await page.goto(new URL("../../../../../dist/offline.html?page=library&skin=roman-empire", import.meta.url).href);
    const world = page.getByRole("dialog", { name: "Roman Empire" }), pane = world.locator(".orbit-pane");
    await choosePlace(world, "ostia-household");
    await world.getByRole("button", { name: "Take stairs up" }).click();
    const canvas = await world.locator("#orbit").elementHandle();
    assert.ok(canvas);
    const depth = async () => Number(await pane.getAttribute("data-cut-depth"));
    assert.equal(await depth(), 1);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const time = new Date("2026-01-01T10:00:00Z");
    await page.clock.install({ time });
    await page.clock.pauseAt(new Date(time.getTime() + 1000));
    await world.getByRole("button", { name: "Back to Ostia", exact: true }).evaluate(b => b instanceof HTMLElement && b.click());
    assert.equal(await depth(), 1);
    assert.equal(await pane.getAttribute("data-floor-position"), "1");
    const samples: number[] = [];
    for (let i = 0; i < 11; i++) {
      await page.clock.runFor(64);
      samples.push(await depth());
    }
    assert.ok(samples.some(d => d > .01 && d < .99), samples.join(", "));
    assert.equal(samples.at(-1), 0);
    assert.ok(await canvas.evaluate(el => el === document.querySelector("#orbit") && el.isConnected));
  });
