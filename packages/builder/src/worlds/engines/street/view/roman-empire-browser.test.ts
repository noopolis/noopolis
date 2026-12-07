import { choosePlace } from "../../../../../scripts/place-finder-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, STORAGE } from "@noopolis/model";
import { registryWorld } from "../../../../simulation/catalog/index.ts";
import { driver, launchChrome as launch } from "../../../../../scripts/chrome-driver.ts";

declare global {
  var worldContext: RenderingContext | null | undefined;
  var lostWorld: boolean | undefined;
}

interface Saved { societies: { people: { id: string; trips: { mode: string }[] }[] }[] }

test("the same Roman canvas takes the camera through Imperial Rome, a domus's stairs and a resident's workplace",
  { skip: !driver, timeout: 45000 }, async (t) => {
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
    await page.locator(".orbit-pane[data-live-tick]").waitFor();
    const canvas = await roman.locator("#orbit").elementHandle();
    assert.ok(canvas);
    const sameWorld = () => canvas.evaluate(el => el.isConnected && el === document.querySelector("#orbit"));
    const focus = (id: string) => page.locator('.orbit-pane[data-skin="roman-empire"][data-city-scope="' + id + '"]').waitFor();

    await button("Zoom in").click();
    assert.notEqual(await page.locator("[data-zoom]").textContent(), "100%");
    await choosePlace(page, "domus-valerii");
    await focus("domus-valerii");
    assert.ok(await sameWorld());
    await button("Take stairs up").click();
    assert.equal(await roman.getByLabel("Building floor").inputValue(), "1");
    await button("Go down one floor").click();
    assert.equal(await roman.getByLabel("Building floor").inputValue(), "0");

    await choosePlace(roman, "rome-curia");
    await focus("rome-curia");
    assert.ok(await sameWorld());

    await choosePlace(roman, "tessera-01");
    await button("Routine").click();
    await button("Add daily trip").click();
    const transport = page.getByLabel("Transport", { exact: true });
    assert.equal(await transport.inputValue(), "Walk");
    await page.getByLabel("From", { exact: true }).fill("Tabularium");
    await page.getByLabel("To", { exact: true }).fill("Curia Julia");
    await transport.selectOption("Cart");
    await button("Add trip").click();
    await page.reload();
    await roman.waitFor();
    const saved = await page.evaluate((key): Saved => JSON.parse(localStorage.getItem(key) ?? "{}"), STORAGE);
    assert.ok(saved.societies[0]?.people.find(p => p.id === "tessera-01")?.trips.some(tr => tr.mode === "Cart"));
    assert.deepEqual(errors, []);
  });

test("opening a Roman landmark cutaway and pressing Escape closes the interior without replacing the canvas",
  { skip: !driver, timeout: 45000 }, async t => {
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
    await choosePlace(world, "rome-curia");
    assert.equal(await pane.getAttribute("data-cutaway"), "rome-curia");
    assert.equal(await pane.getAttribute("data-cut-depth"), "1");
    await page.keyboard.press("Escape");
    assert.equal(await pane.getAttribute("data-cutaway"), "");
    assert.equal(await pane.getAttribute("data-cut-depth"), "0");
    assert.equal(page.url(), address);
    assert.ok(await canvas.evaluate(el => el === document.querySelector("dialog #orbit") && el instanceof HTMLCanvasElement &&
      !!window.worldContext && !window.lostWorld && (el.getContext("webgl2") || el.getContext("2d")) === window.worldContext));
  });

test("leaving an upper floor of a Roman domus closes its roof progressively",
  { skip: !driver, timeout: 45000 }, async t => {
    const browser = await launch();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, reducedMotion: "reduce" });
    await page.context().setOffline(true);
    await page.goto(new URL("../../../../../dist/offline.html?page=library&skin=roman-empire", import.meta.url).href);
    const world = page.getByRole("dialog", { name: "Roman Empire" }), pane = world.locator(".orbit-pane");
    await choosePlace(world, "domus-valerii");
    await world.getByRole("button", { name: "Take stairs up" }).click();
    const canvas = await world.locator("#orbit").elementHandle();
    assert.ok(canvas);
    const depth = async () => Number(await pane.getAttribute("data-cut-depth"));
    assert.equal(await depth(), 1);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const time = new Date("2026-01-01T10:00:00Z");
    await page.clock.install({ time });
    await page.clock.pauseAt(new Date(time.getTime() + 1000));
    await page.keyboard.press("Escape");
    const samples: number[] = [];
    for (let i = 0; i < 15; i++) {
      await page.clock.runFor(64);
      samples.push(await depth());
    }
    assert.ok(samples.some(d => d > .01 && d < .99) || samples.at(-1) === 0, samples.join(", "));
    assert.equal(samples.at(-1), 0);
    assert.ok(await canvas.evaluate(el => el === document.querySelector("#orbit") && el.isConnected));
  });
