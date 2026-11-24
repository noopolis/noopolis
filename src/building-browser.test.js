import assert from "node:assert/strict";
import test from "node:test";
import { summitWorld } from "./summit-worlds.js";
import { presets } from "./presets.js";
import { projectFromTemplate } from "./projects.js";
import { emptyWorkspace, STORAGE } from "./model.js";
import { buildingLayout } from "./building-layout.js";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
async function openProject(browser, s, { software = false, width = 1440 } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const failures = [];
  page.on("pageerror", (e) => failures.push(e.message));
  await page.addInitScript(
    ({ s, key, w, software }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify({ ...w, active: s.id, societies: [s] }));
      if (software) {
        const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          return type === "webgl" ? null : get.call(this, type, ...args);
        };
      }
    },
    { s, key: STORAGE, w: emptyWorkspace(), software },
  );
  const url = new URL("../index.html", import.meta.url);
  url.searchParams.set("page", "canvas");
  await page.goto(url.href);
  await page.locator(".building-pane").waitFor();
  return { page, failures };
}

test(
  "summit rooms contain their own delegates and the hall stays in place through orbit, pan and zoom",
  { skip: !driver, timeout: 45000 },
  async (t) => {
    const { chromium } = await import(driver),
      browser = await chromium.launch({ headless: true, channel: "chrome" });
    t.after(() => browser.close());
    const s = summitWorld("G7"),
      { page, failures } = await openProject(browser, s);
    assert.equal(await page.locator(".building-room").count(), 8);
    assert.equal(await page.locator(".building-plenary").innerText(), "Plenary");
    assert.equal(await page.locator(".orbit-space").getAttribute("data-mode"), "pan");
    await page.getByRole("button", { name: "Orbit", exact: true }).click();
    const center = async (id) =>
      page.locator('[data-orbit-id="' + id + '"]').evaluate((el) => {
        const b = el.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      });
    const separation = async () => {
      const a = await center("japan/1"),
        b = await center("italy/1");
      return { x: a.x - b.x, y: a.y - b.y };
    };
    const initial = await separation(),
      near = await center("japan/1");
    const area = await page.locator(".orbit-space").boundingBox(),
      x = area.x + 24,
      y = area.y + 42;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 18, y, { steps: 3 });
    await page.mouse.up();
    const horizontal = await separation();
    assert.ok(
      horizontal.x > initial.x + 8,
      "the nearer wing moves right relative to the far wing when dragged right",
    );
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 14, { steps: 3 });
    await page.mouse.up();
    assert.ok((await separation()).y > initial.y + 3, "dragging down tips the nearer wing downward");
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.keyboard.down("Meta");
    await page.mouse.move(x + 22, y + 15, { steps: 3 });
    await page.keyboard.up("Meta");
    await page.mouse.up();
    const pan = await center("japan/1");
    assert.ok(Math.abs(pan.x - near.x - 22) < 1 && Math.abs(pan.y - near.y - 15) < 1);
    assert.equal(
      await page.getByRole("button", { name: "Orbit", exact: true }).getAttribute("aria-pressed"),
      "true",
    );
    await page.getByLabel("Find a room").selectOption("european-union/1");
    assert.match(await page.locator(".map-title").innerText(), /2 representatives/);
    for (const p of s.people.filter((p) => p.teamIds.includes("european-union"))) {
      await page.getByRole("button", { name: "Inspect " + p.name, exact: true }).click();
      assert.equal(await page.locator("#inspector").getAttribute("data-entity"), p.id);
    }
    await page.getByRole("button", { name: "Floor plan", exact: true }).click();
    assert.equal(await page.locator(".orbit-space").getAttribute("data-mode"), "pan");
    await page.reload();
    assert.equal(await page.getByLabel("Find a room").inputValue(), "european-union/1");
    assert.equal(
      await page.getByRole("button", { name: "Floor plan", exact: true }).getAttribute("aria-pressed"),
      "true",
    );
    await page.getByRole("button", { name: "Canvas", exact: true }).click();
    await page.locator(".viewport").waitFor();
    await page.getByRole("button", { name: "Summit hall", exact: true }).click();
    assert.equal(await page.locator(".building-pane").getAttribute("data-scene"), "summit");
    assert.deepEqual(failures, []);
  },
);

test(
  "all 200 assembly seats are accessible on the office floors, including offline mobile",
  { skip: !driver, timeout: 60000 },
  async (t) => {
    const { chromium } = await import(driver),
      browser = await chromium.launch({ headless: true, channel: "chrome" });
    t.after(() => browser.close());
    const s = projectFromTemplate(presets.find((p) => p.id === "preset-ward-assembly"));
    const { page, failures } = await openProject(browser, s, { width: 390, software: true }),
      b = buildingLayout(s);
    const chooser = page.getByLabel("Building floor"),
      all = new Set();
    assert.equal(await chooser.inputValue(), "4");
    for (const [i, floor] of b.floors.entries()) {
      await chooser.selectOption(String(i));
      assert.equal(await page.locator(".building-pane").getAttribute("data-floor"), String(i + 1));
      const ids = await page.locator(".city-resident").evaluateAll((els) => els.map((el) => el.dataset.orbitId));
      assert.deepEqual(new Set(ids), new Set(floor.flatMap((r) => r.people.map((p) => p.id))));
      ids.forEach((id) => all.add(id));
    }
    assert.equal(all.size, 200);
    const room = b.floors[0].at(-1);
    await page.getByLabel("Find a room").selectOption(room.key);
    assert.equal(await page.locator(".building-pane").getAttribute("data-floor"), "1");
    await page.getByRole("button", { name: "Inspect " + room.people[0].name, exact: true }).click();
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), room.people[0].id);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.ok(
      await page.locator("#orbit").evaluate((c) => {
        const ctx = c.getContext("2d");
        return ctx.getImageData(c.width / 2, c.height / 2, 1, 1).data[3] > 0;
      }),
    );
    assert.deepEqual(failures, []);
  },
);
