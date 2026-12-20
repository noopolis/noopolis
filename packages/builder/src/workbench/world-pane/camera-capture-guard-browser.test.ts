// The camera shot guard: it holds for the intended place and pose in both panes, rejects a stale pane, and follows
// repeated eye level and overhead switches without ever passing early.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { addCamera, installCameraService, setCameraView, setDuty, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { readCapture, waitForCapture } from "./camera-capture-test-support.ts";
import { openScene } from "./v33-browser-test-support.ts";

const panel = (page: Page) => page.locator(".v33-systems-panel");
const LOBBY = "gvb-dispatch";

describe.skipIf(!driver)("V33 camera capture guard", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => { await browser.close(); await site.close(); };
  });

  test("it passes only for the intended place and settled pose in both panes, and follows repeated switches", { timeout: 500_000 }, async () => {
    const s = validateSociety(registryDocument("society/amsterdam"));
    installCameraService(s, "stadhuis");
    const lobby = addCamera(s, LOBBY, "Lobby");
    setCameraView(s, lobby.id, "desk");
    setDuty(s, s.people[0]?.id ?? "", "operator");
    const { page, errors } = await openScene(browser, site.origin, validateSociety(s));
    for (const selector of ['[data-v33-tool="measure"]', '[data-measure="systems"]', '[data-sys-card="services"]', '[data-sys-card="feeds"]']) await page.locator(selector).click();
    await panel(page).getByLabel("Watching as").selectOption("role:operator");
    await panel(page).getByRole("button", { name: "Open Lobby" }).click();
    await panel(page).locator('[data-feed="live"]').waitFor({ timeout: 90_000 });

    const first = await waitForCapture(page, { place: LOBBY, eye: true });
    assert.match(first.key, /low/, "the settled reading is at eye level");
    // Negative controls: the same settled view must not pass for another place or pose, nor with one stale pane.
    assert.equal((await readCapture(page, { place: "stadhuis", eye: true })).ok, false, "another place");
    assert.equal((await readCapture(page, { place: LOBBY, eye: false })).ok, false, "the other pose");
    // A stale pane: change one attribute of one pane and read in the same turn, before the engine can restamp it; `put`
    // gives back what was there, so each control starts from the real settled view.
    type Stale = { pane: "main" | "tile"; attr: string; value: string | null };
    const change = (stale: Stale, put: boolean) => page.evaluate(({ pane, attr, value, back }) => {
      const panes = [...document.querySelectorAll<HTMLElement>(".orbit-pane")];
      const el = pane === "main" ? panes.find((x) => !x.closest(".v33-cam-render")) : panes.find((x) => !!x.closest(".v33-cam-render"));
      if (!el) return;
      const mark = `data-was-${attr.replace("data-", "")}`;
      if (back) { const was = el.getAttribute(mark); if (was === "\u0000") el.removeAttribute(attr); else el.setAttribute(attr, was ?? ""); el.removeAttribute(mark); return; }
      el.setAttribute(mark, el.getAttribute(attr) ?? "\u0000");
      if (value === null) el.removeAttribute(attr); else el.setAttribute(attr, value);
    }, { ...stale, back: put });
    const eyeAt: Stale[] = [
      { pane: "main", attr: "data-camera-low", value: null }, { pane: "tile", attr: "data-camera-low", value: null },
      { pane: "main", attr: "data-lens", value: "1 0" }, { pane: "tile", attr: "data-lens", value: "1 0" },
      { pane: "main", attr: "data-cutaway", value: "stadhuis" }, { pane: "tile", attr: "data-cutaway", value: "stadhuis" },
      { pane: "main", attr: "data-cut-depth", value: "0.2" }, { pane: "tile", attr: "data-cut-depth", value: "0.2" },
    ];
    for (const stale of eyeAt) {
      await change(stale, false);
      assert.equal((await readCapture(page, { place: LOBBY, eye: true })).ok, false, `${stale.pane} ${stale.attr} stale at the right place must not pass at eye level`);
      await change(stale, true);
      await waitForCapture(page, { place: LOBBY, eye: true });
    }
    // Both panes agreeing on the wrong place is no better: both say City hall while the shot is the Lobby.
    await change({ pane: "main", attr: "data-cutaway", value: "stadhuis" }, false);
    await change({ pane: "tile", attr: "data-cutaway", value: "stadhuis" }, false);
    assert.equal((await readCapture(page, { place: LOBBY, eye: true })).ok, false, "both panes on the wrong place");
    assert.equal((await readCapture(page, { place: "stadhuis", eye: true })).ok, true, "the guard reads what the panes say, so the wrong place passes only when asked for");
    await change({ pane: "main", attr: "data-cutaway", value: "stadhuis" }, true);
    await change({ pane: "tile", attr: "data-cutaway", value: "stadhuis" }, true);
    await waitForCapture(page, { place: LOBBY, eye: true });
    // Repeated shots: each switch is waited for in both panes, and what passes really is in that pose.
    const lowOf = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".orbit-pane")].map((el) => el.hasAttribute("data-camera-low")));
    for (const eye of [false, true, false, true, false]) {
      await page.locator(`.v33-systems-panel [role="radio"][data-angle="${eye ? "desk" : "overhead"}"]`).click();
      const read = await waitForCapture(page, { place: LOBBY, eye });
      assert.equal(read.ok, true);
      assert.ok((await lowOf()).every((low) => low === eye), `both panes are ${eye ? "at eye level" : "overhead"} when the guard passes`);
      if (!eye) for (const pane of ["main", "tile"] as const) {
        const stale: Stale = { pane, attr: "data-camera-low", value: "" };
        await change(stale, false);
        assert.equal((await readCapture(page, { place: LOBBY, eye: false })).ok, false, `${pane} still at eye level must not pass overhead`);
        await change(stale, true);
        await waitForCapture(page, { place: LOBBY, eye: false });
      }
    }
    await page.close();
    assert.deepEqual(errors, []);
  });
});
