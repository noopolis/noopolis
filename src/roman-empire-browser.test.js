import assert from "node:assert/strict";
import test from "node:test";
import { emptyWorkspace, STORAGE } from "./model.js";
import { romanEmpire } from "./roman-empire-preset.js";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("the Roman regional map drills into two cities and finds residents by their stable ID",
  { skip: !driver, timeout: 30000 }, async (t) => {
    const project = romanEmpire();
    const { chromium } = await import(driver);
    const browser = await chromium.launch({ headless: true, channel: "chrome" });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(6500);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const url = new URL("../dist/offline.html?page=canvas&project=roman-empire#roman-empire", import.meta.url);
    await page.addInitScript(({ key, workspace }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(workspace));
    }, { key: STORAGE, workspace: { ...emptyWorkspace(), active: project.id, societies: [project] } });
    await page.context().setOffline(true);
    await page.goto(url.href);

    const roman = page.locator('.orbit-pane[data-skin="roman-empire"]');
    const button = name => page.getByRole("button", { name, exact: true });
    const city = id => page.locator('.orbit-pane[data-skin="metropolis"][data-skin-owner="' + id + '"]');
    await roman.waitFor();
    await button("Zoom in").click();
    assert.notEqual(await page.locator("[data-zoom]").textContent(), "100%");
    await button("Latium").click();
    await page.getByRole("heading", { name: "Latium", exact: true }).waitFor();
    await page.getByLabel("Find a place or resident").selectOption("stylus-02");
    assert.equal(await page.locator("#inspector").getAttribute("data-entity"), "stylus-02");
    await button("Rome").click();
    await city("rome").waitFor();
    await page.locator("button.skin-back").click();
    await roman.waitFor();
    await button("Ostia").click();
    await city("ostia").waitFor();
    await page.reload();
    await city("ostia").waitFor();
    assert.deepEqual(errors, []);
  });
