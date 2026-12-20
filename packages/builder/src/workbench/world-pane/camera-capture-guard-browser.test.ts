// The camera shot guard: it holds for the intended place and pose in both panes, rejects a stale pane, and follows
// repeated eye level and overhead switches without ever passing early.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { addCamera, installCameraService, setCameraView, setDuty, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { readCapture, waitForCapture, STILL_FRAMES, type CaptureWant } from "./camera-capture-test-support.ts";
import { openScene } from "./v33-browser-test-support.ts";

const panel = (page: Page) => page.locator(".v33-systems-panel");
const LOBBY = "gvb-dispatch";
// The Lobby front desk and plant heading, from the independent geometry check of the dispatch floor.
const DESK: [number, number] = [-0.0462, 0.99893];
const EYE: CaptureWant = { place: LOBBY, eye: true, tile: DESK, main: DESK };
const FLAT: CaptureWant = { place: LOBBY, eye: false, tile: [0.53967, 0.84188] };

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

    const first = await waitForCapture(page, EYE);
    assert.match(first.key, /low/, "the settled reading is at eye level");
    // Negative controls: the same settled view must not pass for another place or pose, nor with one stale pane.
    assert.equal((await readCapture(page, { ...EYE, place: "stadhuis" })).ok, false, "another place");
    assert.equal((await readCapture(page, FLAT)).ok, false, "the other pose");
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
      assert.equal((await readCapture(page, EYE)).ok, false, `${stale.pane} ${stale.attr} stale at the right place must not pass at eye level`);
      await change(stale, true);
      await waitForCapture(page, EYE);
    }
    // Both panes agreeing on the wrong place is no better: both say City hall while the shot is the Lobby.
    await change({ pane: "main", attr: "data-cutaway", value: "stadhuis" }, false);
    await change({ pane: "tile", attr: "data-cutaway", value: "stadhuis" }, false);
    assert.equal((await readCapture(page, EYE)).ok, false, "both panes on the wrong place");
    assert.equal((await readCapture(page, { ...EYE, place: "stadhuis" })).ok, true, "the guard reads what the panes say, so the wrong place passes only when asked for");
    await change({ pane: "main", attr: "data-cutaway", value: "stadhuis" }, true);
    await change({ pane: "tile", attr: "data-cutaway", value: "stadhuis" }, true);
    await waitForCapture(page, EYE);
    // Headings that are wrong, missing or malformed, in each pane on its own and in both together, with every other stamp right.
    const lens = (pane: "main" | "tile", value: string | null) => change({ pane, attr: "data-lens", value }, false);
    const unlens = (pane: "main" | "tile") => change({ pane, attr: "data-lens", value: null }, true);
    for (const [name, value] of [["wrong", "1 0"], ["missing", null], ["not a number", "NaN 1"], ["infinite", "Infinity 0"], ["too short", "1"], ["too long", "1 0 0"], ["words", "left right"], ["not a direction", "5 0"], ["empty", ""]] as const) {
      for (const panes of [["main"], ["tile"], ["main", "tile"]] as const) {
        for (const pane of panes) await lens(pane, value);
        assert.equal((await readCapture(page, EYE)).ok, false, `a ${name} heading in ${panes.join(" and ")} must not pass`);
        for (const pane of panes) await unlens(pane);
      }
    }
    await waitForCapture(page, EYE);
    // Both panes publish the same wrong heading, and also render it: it still must not match the expected pose.
    const turned = "0 0 -1 0 -1 0";
    // Both panes are turned at once and stay turned through the assertion; the stamps they had are kept to give back.
    const turnBoth = () => page.evaluate((tokens) => {
      const panes = [...document.querySelectorAll<HTMLElement>(".orbit-pane")];
      const both = [panes.find((x) => !x.closest(".v33-cam-render")), panes.find((x) => !!x.closest(".v33-cam-render"))];
      return both.map((el) => {
        if (!el) return null;
        const old = { camera: el.dataset["camera"] ?? "", lens: el.dataset["lens"] ?? "" };
        el.dataset["camera"] = [...old.camera.split(" ").slice(0, 5), ...tokens.split(" "), ...old.camera.split(" ").slice(11)].join(" ");
        el.dataset["lens"] = "-1.00000 0.00000";
        return old;
      });
    }, turned);
    const looks = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".orbit-pane")].map((el) => ({ tile: !!el.closest(".v33-cam-render"), lens: el.dataset["lens"], axes: (el.dataset["camera"] ?? "").split(" ").slice(5, 11).join(" ") })));
    const kept = await turnBoth();
    assert.ok(kept.every((old) => old !== null), "both panes were found and turned");
    const during = await looks();
    assert.equal(during.length, 2);
    assert.ok(during.every((pane) => pane.lens === "-1.00000 0.00000" && pane.axes === turned), `both panes stand turned together: ${JSON.stringify(during)}`);
    assert.equal((await readCapture(page, EYE)).ok, false, "panes that publish and render the same wrong heading must not pass");
    await page.evaluate((old) => {
      const panes = [...document.querySelectorAll<HTMLElement>(".orbit-pane")];
      [panes.find((x) => !x.closest(".v33-cam-render")), panes.find((x) => !!x.closest(".v33-cam-render"))].forEach((el, i) => {
        const was = old[i];
        if (el && was) { el.dataset["camera"] = was.camera; el.dataset["lens"] = was.lens; }
      });
    }, kept);
    await waitForCapture(page, EYE);
    // One bad frame between good ones starts the count again: the wait cannot finish before eight clean frames after it.
    const flicker = page.evaluate(() => new Promise<{ restoredAt: number }>((done) => {
      const el = [...document.querySelectorAll<HTMLElement>(".orbit-pane")].find((x) => !!x.closest(".v33-cam-render"));
      const good = el?.dataset["lens"] ?? "";
      let frames = 0;
      const tick = (): void => {
        frames++;
        if (frames === 3 && el) el.dataset["lens"] = "NaN NaN";
        if (frames === 4 && el) { el.dataset["lens"] = good; done({ restoredAt: performance.now() }); return; }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }));
    const waited = await waitForCapture(page, EYE);
    const { restoredAt } = await flicker;
    assert.ok(waited.since >= restoredAt - 20 && waited.run >= STILL_FRAMES, `the passing run began at ${waited.since}, after the bad frame was restored at ${restoredAt}, and lasted ${waited.run} frames`);
    // Repeated shots: each switch is waited for in both panes, and what passes really is in that pose.
    const lowOf = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".orbit-pane")].map((el) => el.hasAttribute("data-camera-low")));
    for (const eye of [false, true, false, true, false]) {
      await page.locator(`.v33-systems-panel [role="radio"][data-angle="${eye ? "desk" : "overhead"}"]`).click();
      const read = await waitForCapture(page, eye ? EYE : FLAT);
      assert.equal(read.ok, true);
      assert.ok((await lowOf()).every((low) => low === eye), `both panes are ${eye ? "at eye level" : "overhead"} when the guard passes`);
      if (!eye) for (const pane of ["main", "tile"] as const) {
        const stale: Stale = { pane, attr: "data-camera-low", value: "" };
        await change(stale, false);
        assert.equal((await readCapture(page, FLAT)).ok, false, `${pane} still at eye level must not pass overhead`);
        await change(stale, true);
        await waitForCapture(page, FLAT);
      }
    }
    await page.close();
    assert.deepEqual(errors, []);
  });
});
