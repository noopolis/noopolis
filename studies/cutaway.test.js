import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { startNoopolis } from "../server/server.js";
import { FORMAT, STORAGE } from "../src/model.js";
import { presets } from "../src/presets.js";
import { projectFromTemplate } from "../src/projects.js";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const site = fileURLToPath(new URL("../.local/newsroom-cutaway/site/index.html", import.meta.url));
const settle = (page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const intersects = (a, b) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

test(
  "the newsroom cutaway and floor plan select the real desks and residents",
  { skip: !driver, timeout: 120_000 },
  async (t) => {
    const folder = await mkdtemp(path.join(tmpdir(), "noopolis-cutaway-test-"));
    t.after(() => rm(folder, { recursive: true, force: true }));
    const s = projectFromTemplate(presets.find((p) => p.id === "preset-local-newsroom"));
    await writeFile(path.join(folder, "noopolis.json"), JSON.stringify({ format: FORMAT, society: s }));
    const { server, url } = await startNoopolis({ folder, indexPath: site });
    const { chromium } = await import(driver),
      browser = await chromium.launch({ headless: true, channel: "chrome" });
    t.after(async () => {
      await browser.close();
      await new Promise((done) => server.close(done));
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(new URL("canvas?project=" + s.id + "#3d", url).href);
    const cutaway = page.getByRole("button", { name: "Cutaway", exact: true });
    const plan = page.getByRole("button", { name: "Floor plan", exact: true });
    const desk = page.getByRole("button", { name: "Open News desk", exact: true });
    const field = page.getByRole("button", { name: "Open Field reporting", exact: true });
    await desk.waitFor();
    assert.equal(await cutaway.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#orbit").evaluate((c) => !!c.getContext("webgl2")), true);
    const cam = page.locator(".orbit-space"),
      area = await cam.boundingBox(),
      initial = await desk.boundingBox();
    const roomSlope = async () => {
      const [a, b] = await Promise.all([desk.boundingBox(), field.boundingBox()]);
      return (b.y - a.y) / (b.x + b.width / 2 - a.x - a.width / 2);
    };
    const startSlope = await roomSlope();
    assert.equal(await cam.getAttribute("data-mode"), "pan");
    await page.getByRole("button", { name: "Orbit", exact: true }).click();
    await page.mouse.move(area.x + 50, area.y + 50);
    await page.mouse.down();
    for (const [dx, dy, sign] of [[24, 0, 1], [-24, 0, -1], [0, 18, 1], [0, -18, -1]]) {
      await page.mouse.move(area.x + 50 + dx, area.y + 50 + dy);
      assert.ok(sign * ((await roomSlope()) - startSlope) > 0.02, `orbit direction for ${dx},${dy}`);
    }
    await page.mouse.move(area.x + 50, area.y + 50);
    await page.mouse.up();
    await cam.press("ArrowRight");
    assert.ok((await roomSlope()) > startSlope + 0.02);
    await cam.press("ArrowLeft");
    await page.mouse.move(area.x + 20, area.y + 20);
    await page.mouse.down();
    await page.keyboard.down("Meta");
    await page.mouse.move(area.x + 54, area.y + 37, { steps: 3 });
    await page.mouse.up();
    await page.keyboard.up("Meta");
    const panned = await desk.boundingBox();
    assert.ok(Math.abs(panned.x - initial.x - 34) < 1 && Math.abs(panned.y - initial.y - 17) < 1);
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    assert.ok(Math.abs((await desk.boundingBox()).x - initial.x) < 1);
    await desk.press("Enter");
    assert.deepEqual(await page.locator(".cutaway-label").allTextContents(), ["Pica-4", "Spool-8"]);
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "news-desk");
    const editor = await page.locator('.cutaway-label[data-orbit-id="mara"]').boundingBox();
    await page.mouse.click(editor.x + editor.width / 2, editor.y + editor.height + 16);
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "mara");
    await page.locator("[data-building-back]").click();
    await plan.click();
    assert.equal(await plan.getAttribute("aria-pressed"), "true");
    assert.match(await page.locator(".city-wall-contours .perimeter").getAttribute("d"), /^M.*Z$/);
    assert.match(await page.locator(".city-wall-contours .partition").getAttribute("d"), /^M/);
    assert.equal(await page.locator(".city-wall-contours .facade").getAttribute("d"), "");
    assert.equal(await cam.getAttribute("data-mode"), "pan");
    // Pick the field office floor through the camera, independently of the label buttons.
    const label = await field.boundingBox();
    await page.mouse.click(label.x + label.width / 2 + 20, label.y - 35);
    await page.getByRole("button", { name: "Inspect Prism-2", exact: true }).first().waitFor();
    assert.deepEqual(await page.locator(".cutaway-label").allTextContents(), ["Relay-3", "Rivet-7", "Prism-2"]);
    await page.locator("[data-building-back]").click();
    await cutaway.click();
    for (const [width, height] of [
      [390, 844],
      [320, 640],
      [720, 360],
      [1440, 920],
    ]) {
      await page.setViewportSize({ width, height });
      for (const mode of [plan, cutaway]) {
        await mode.click();
        await settle(page);
        const left = await desk.boundingBox(),
          right = await field.boundingBox(),
          stage = await cam.boundingBox();
        assert.ok(!intersects(left, right));
        for (const box of [left, right]) {
          assert.ok(box.x >= stage.x - 1 && box.y >= stage.y - 1);
          assert.ok(
            box.x + box.width <= stage.x + stage.width + 1 && box.y + box.height <= stage.y + stage.height + 1,
          );
        }
      }
      assert.ok(
        !intersects(
          await cutaway.boundingBox(),
          await page.getByRole("button", { name: "Add node", exact: true }).boundingBox(),
        ),
      );
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    }
    await page.locator(".map-stage").evaluate((el) => {
      el.style.width = "460px";
      el.style.height = "420px";
    });
    await settle(page);
    assert.equal(
      await page.locator("#orbit").evaluate((c) => c.width),
      Math.round((await cam.boundingBox()).width),
    );
    await page.locator(".cutaway-pane").evaluate((el) => (el.hidden = true));
    await settle(page);
    await page.locator(".cutaway-pane").evaluate((el) => (el.hidden = false));
    await settle(page);
    assert.equal(await desk.isVisible(), true);
    for (let i = 0; i < 3; i++) {
      await page.getByRole("button", { name: "Canvas", exact: true }).click();
      await page.getByRole("button", { name: "World", exact: true }).click();
      await desk.waitFor();
    }
    const offline = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const requests = [];
    offline.on("request", (req) => {
      if (/^https?:/.test(req.url())) requests.push(req.url());
    });
    offline.on("pageerror", (e) => errors.push(e.message));
    await offline.addInitScript((key) => localStorage.setItem(key, "previous workspace"), STORAGE);
    await offline.goto(new URL("offline.html", pathToFileURL(site)).href);
    await offline.getByRole("button", { name: "Open saved" }).click();
    await offline.getByRole("button", { name: /^Local newsroom/ }).click();
    await offline.getByRole("button", { name: "Open News desk", exact: true }).click();
    assert.equal(await offline.locator(".cutaway-label").count(), 2);
    assert.equal(await offline.evaluate((key) => localStorage.getItem(key), STORAGE), "previous workspace");
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
  },
);
