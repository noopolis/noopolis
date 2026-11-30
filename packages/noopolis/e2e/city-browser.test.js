import { choosePlace } from "@noopolis/builder/drivers/place-finder";
import assert from "node:assert/strict";
import { test } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { startNoopolis } from "../server/server.js";
import { canalWard } from "@noopolis/builder/presets";
import { FORMAT, STORAGE, emptyWorkspace } from "@noopolis/builder/core";
import { cityLayout, streetMesh } from "@noopolis/builder/city";
import { cityCamera, placeAt } from "@noopolis/builder/render";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const settle = (p) =>
  p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

test(
  "the city opens from a saved design, and a resident can be followed through a real door to the right floor",
  { skip: !driver, timeout: 100000 },
  async (t) => {
    const dir = await mkdtemp(path.join(tmpdir(), "noopolis-city-"));
    t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
    // Three families establish the smallest town with a shared bedroom and two children.
    const s = canalWard(3);
    await writeFile(path.join(dir, "noopolis.json"), JSON.stringify({ format: FORMAT, society: s }));
    const { server, url } = await startNoopolis({ folder: dir });
    const { chromium } = await import(driver),
      browser = await chromium.launch({ headless: true, channel: "chrome" });
    t.onTestFinished(async () => {
      await browser.close();
      await new Promise((done) => server.close(done));
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(new URL("canvas?project=" + s.id, url).href);
    await page.locator(".city-pane").waitFor();
    const text = () => page.locator(".map-title p").innerText();
    assert.equal(await text(), "3 homes · 1 school · 1 workplace · 9 residents");
    await choosePlace(page, "lockside");
    await page.locator('[data-city-scope="lockside"] .city-building:visible').first().waitFor();
    assert.equal(await text(), "3 homes · 1 school · 1 workplace · 9 residents");
    await page.locator(".orbit-path button").first().click();
    const space = page.locator(".orbit-space"),
      rect = await space.boundingBox();
    const city = cityLayout(s),
      mesh = streetMesh(city);
    const camera = cityCamera(
      city.bounds,
      5.1,
      { yaw: -0.65, tilt: 0.64, zoom: 1, orbitPan: { x: 0, y: 0 } },
      rect.width,
      rect.height,
    );
    const home = city.places.get("home-anvil"),
      at = camera.project(home.anchor);
    const separation = () =>
      page.evaluate(() => {
        const x = (id) => {
          const r = document.querySelector('[data-orbit-id="' + id + '"]').getBoundingClientRect();
          return r.x + r.width / 2;
        };
        return x("lockside-school") - x("lockside-works");
      });
    const before = await separation();
    assert.equal(await space.getAttribute("data-mode"), "pan");
    await page.getByRole("button", { name: "Orbit", exact: true }).click();
    const edge = rect.x + rect.width - 60, mid = rect.y + rect.height * 0.55;
    await page.mouse.move(edge, mid);
    await page.mouse.down();
    await page.mouse.move(edge + 18, mid, { steps: 3 });
    await page.mouse.up();
    assert.ok(
      (await separation()) > before + 8,
      "the front school moves right relative to the rear office when dragged right",
    );
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    const originalUrl = page.url();
    await page.evaluate(() => (window.firstCityCanvas = document.querySelector("#orbit")));
    await page.mouse.move(rect.x + at.x, rect.y + at.y + 6);
    const wheelAtHome = async (delta, steps) => {
      for (let i = 0; i < steps; i++) await page.mouse.wheel(0, delta);
      await settle(page);
    };
    await wheelAtHome(-125, 30);
    assert.ok(
      await page.evaluate(() => document.querySelector("#orbit") === window.firstCityCanvas),
      "wheel keeps the same city canvas",
    );
    assert.equal(page.url(), originalUrl);
    assert.equal(await page.locator(".city-pane").getAttribute("data-cutaway"), home.id);
    assert.ok(Number(await page.locator(".city-pane").getAttribute("data-cut-depth")) > 0.95);
    assert.equal(await text(), "3 homes · 1 school · 1 workplace · 9 residents");
    assert.equal(await page.locator(".city-resident").count(), 4);
    await wheelAtHome(125, 30);
    assert.ok(Number(await page.locator(".city-pane").getAttribute("data-cut-depth")) < 0.1);
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    let picked = false;
    for (const dx of [0, -6, 6, -12, 12])
      for (const dy of [5, 9, 12, 16]) {
        if (picked || placeAt(mesh, camera, at.x + dx, at.y + dy) !== home.id) continue;
        const x = rect.x + at.x + dx,
          y = rect.y + at.y + dy;
        if (await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest("button"), [x, y]))
          continue;
        await page.mouse.click(x, y);
        picked = true;
      }
    assert.ok(picked, "picked real roof geometry independently of a label");
    await page.locator('[data-city-scope="home-anvil"]').waitFor();
    assert.equal(await text(), "4 residents · 3 bedrooms · 1 floor");
    await page.locator(".city-room").first().waitFor({ state: "attached" });
    assert.equal(
      await page
        .locator(".city-room")
        .evaluateAll((els) => els.filter((e) => e.textContent === "Child’s room").length),
      2,
    );
    const child = home.members.find((p) => p.householdRole === "child");
    const person = page.locator('.city-resident[data-orbit-id="' + child.id + '"]');
    await person.click();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), child.id);
    await page.locator('.city-connections [data-city-go="lockside-school"]').click();
    assert.equal(await page.locator(".city-pane").getAttribute("data-city-scope"), "lockside-school");
    await page.locator('[data-cutaway="lockside-school"] .city-resident.chosen').waitFor({ state: "attached" });
    assert.equal(await page.locator(".city-resident.chosen").getAttribute("data-orbit-id"), child.id);
    await page.getByRole("button", { name: "Floor plan", exact: true }).click();
    assert.equal(await space.getAttribute("data-mode"), "pan");
    await page.locator('.city-connections [data-city-go="home-anvil"]').click();
    await page.locator('[data-cutaway="home-anvil"] .city-resident.chosen').waitFor({ state: "attached" });
    assert.equal(await page.locator(".city-resident.chosen").getAttribute("data-orbit-id"), child.id);
    assert.equal(await space.getAttribute("data-mode"), "orbit");
    await page.locator(".orbit-path button").first().click();
    await page.getByRole("button", { name: "Add node", exact: true }).click();
    await page.locator('[data-pane="world"] [data-zoom]').filter({ hasText: /^100%$/ }).waitFor();
    await page.getByRole("tab", { name: "Presets" }).click();
    await page.getByRole("button", { name: "Families", exact: true }).click();
    const family = page.getByRole("button", { name: /Lumen household/ });
    const targetArea = await space.boundingBox();
    const streetCamera = cityCamera(
      city.bounds,
      5.1,
      { yaw: -0.65, tilt: 0.64, zoom: 1, orbitPan: { x: 0, y: 0 } },
      targetArea.width,
      targetArea.height,
    );
    const street = streetCamera.project([-3.45, 0.3, 0]);
    assert.equal(placeAt(mesh, streetCamera, street.x, street.y), "lockside");
    await family.dragTo(space, { targetPosition: { x: street.x, y: street.y } });
    const insertedParent = await page.evaluate(
      (key) =>
        JSON.parse(localStorage.getItem(key)).societies[0].teams.find((t) => t.name === "Lumen household")
          ?.parentId,
      STORAGE,
    );
    assert.equal(insertedParent, "lockside");
    assert.equal(await page.locator(".canvas-heading").innerText(), "Lumen household");
    assert.equal(await text(), "4 residents · 3 bedrooms · 1 floor");
    await page.locator(".city-resident").first().click();
    await page.getByRole("button", { name: "Edit profile", exact: true }).click();
    await page.getByLabel("Household role").selectOption("child");
    await page.getByRole("button", { name: "Save profile", exact: true }).click();
    assert.equal(await text(), "4 residents · 4 bedrooms · 2 floors");
    await page.reload();
    await page.locator(".city-pane").waitFor();
    assert.equal(await text(), "4 residents · 4 bedrooms · 2 floors");
    await page.getByRole("button", { name: "Canvas", exact: true }).click();
    await page.locator(".viewport").waitFor();
    await page.getByRole("button", { name: "World", exact: true }).click();
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 740 });
      await choosePlace(page, "lockside-works");
      await settle(page);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      const toolbar = await page.locator(".city-toolbar").boundingBox();
      assert.ok(toolbar.x >= 0 && toolbar.x + toolbar.width <= width);
    }

    const offline = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const requests = [];
    offline.on("request", (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url());
    });
    offline.on("pageerror", (e) => errors.push(e.message));
    const full = canalWard(),
      work = cityLayout(full).places.get("lockside-works"),
      worker = work.plan.floors[1][0].people[0];
    await offline.addInitScript(
      ({ key, data }) => {
        localStorage.setItem(key, JSON.stringify(data));
        // The same scene must be selectable on a device without WebGL.
        const context = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          return /^webgl/.test(type) ? null : context.call(this, type, ...args);
        };
      },
      { key: STORAGE, data: { ...emptyWorkspace(), active: full.id, societies: [full] } },
    );
    const file = pathToFileURL(createRequire(import.meta.url).resolve("@noopolis/builder/dist/offline.html"));
    file.searchParams.set("page", "canvas");
    file.searchParams.set("place", worker.teamIds[0]);
    file.hash = "city";
    await offline.goto(file.href);
    await offline.locator('.city-resident[data-orbit-id="' + worker.id + '"]').click();
    await offline.locator('#inspector [data-action="select"][data-id="lockside-works"]').click();
    await offline.locator('[data-cutaway="lockside-works"] .city-resident.chosen').waitFor({ state: "attached" });
    assert.equal(await offline.getByLabel("Building floor").inputValue(), "1");
    assert.equal(await offline.locator(".city-resident.chosen").getAttribute("data-orbit-id"), worker.id);
    assert.equal(await offline.locator(".city-resident").count(), 10);
    const occupancy = await offline.locator("#orbit").evaluate((c) => {
      const pixels = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) n++;
      return n / (pixels.length / 4);
    });
    assert.ok(occupancy > 0.04 && occupancy < 0.95);
    await offline.evaluate(
      ({ key, id }) => {
        const sessionKey = "noopolis.view.v2." + key;
        const old = {
          view: "3d",
          focus: id,
          selected: id,
          cityFloor: 1,
          cityVersion: 1,
          zoom: 2.8,
          orbitPan: { x: 300, y: 450 },
        };
        window.addEventListener("pagehide", () => sessionStorage.setItem(sessionKey, JSON.stringify(old)), {
          once: true,
        });
        history.replaceState(null, "", location.pathname + "?page=canvas&project=" + key + "#city");
      },
      { key: full.id, id: work.id },
    );
    await offline.reload();
    assert.equal(await offline.locator(".city-pane").getAttribute("data-city-scope"), work.id);
    assert.equal(await offline.getByLabel("Building floor").inputValue(), "1");
    assert.ok(parseInt(await offline.locator("[data-zoom]").innerText()) > 100);
    await offline.getByRole("button", { name: "Fit view", exact: true }).first().click();
    await offline.locator("[data-zoom]").filter({ hasText: /^100%$/ }).waitFor();
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
  },
);
