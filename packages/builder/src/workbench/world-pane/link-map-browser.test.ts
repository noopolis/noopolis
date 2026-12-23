// A link to another world drawn over the map while the Linked simulations sheet is open (Design-Board v33
// buildbridgedone): the pin stands on the city's own map origin as the camera projects it, the dashed line keeps the
// real bearing to the linked city, every mark is named for assistive technology, and no mark lies under a control or
// another mark, on five layouts; on touch screens a finger still pans the map through the marks and reaches the sheet. A link its receiver has not allowed never reads as delivering.
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import type { Browser, Page } from "playwright-core";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist, type StaticSite } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const LAYOUTS = { desktop: [1440, 900], landscape: [1194, 834], portrait: [834, 1194], phone: [390, 844], "small phone": [320, 568] } as const;
// The cities' map origins (cities/<id>/city.json) and the starting bearing between them, worked out here on its own.
const DAM = [52.3731, 4.8929], MITTE = [52.5186, 13.3982];
function bearing([a, b]: readonly number[], [c, d]: readonly number[]): number {
  const r = Math.PI / 180, [la1, lo1, la2, lo2] = [a! * r, b! * r, c! * r, d! * r];
  return Math.atan2(Math.sin(lo2 - lo1) * Math.cos(la2), Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(lo2 - lo1)) / r;
}

describe.skipIf(!driver)("Linked world on the map", () => {
  let browser: Browser;
  let site: StaticSite;
  beforeAll(async () => {
    browser = await launchChrome();
    site = await serveDist();
    return async () => {
      await browser.close();
      await site.close();
    };
  });

  async function open(width: number, height: number, allowed: boolean): Promise<Page> {
    const amsterdam = validateSociety(registryDocument("society/amsterdam")), berlin = validateSociety(registryDocument("society/berlin"));
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 1000, isMobile: width < 1000 });
    const grant = allowed ? { [berlin.id]: [amsterdam.id] } : {};
    const links = { links: [{ id: "wtest1", source: amsterdam.id, target: berlin.id, carries: "weather", every: 60, state: "active" }], accepts: grant, allows: grant, received: {} };
    await page.addInitScript((value) => { if (!sessionStorage.getItem("linked")) { localStorage.setItem("noopolis.world-links.v1", value); sessionStorage.setItem("linked", "1"); } }, JSON.stringify(links));
    await openWithWorkspace(page, `${site.origin}canvas/?project=${amsterdam.id}#world`, { ...emptyWorkspace(), active: amsterdam.id, societies: [amsterdam, berlin] });
    await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 120_000 });
    // Add a system's Shared weather opens the sheet through this event.
    await page.evaluate(() => window.dispatchEvent(new Event("noopolis:open-links")));
    await page.getByRole("region", { name: "Linked simulations" }).waitFor();
    await page.getByRole("group", { name: "Linked world on the map" }).waitFor();
    // The marks settle once both the link sheet and the away card stop moving across two 600ms intervals (beyond the
    // 250ms clear-box re-check and a repaint).
    await page.waitForFunction(() => {
      const card = document.querySelector<HTMLElement>(".street-link-away");
      const sheet = document.querySelector<HTMLElement>(".v33-link-sheet");
      const c = card?.getBoundingClientRect(), s = sheet?.getBoundingClientRect();
      if (!c || !s || c.width <= 0 || s.width <= 0) return false;
      const key = `${Math.round(c.left)},${Math.round(c.top)}|${Math.round(s.left)},${Math.round(s.top)},${Math.round(s.width)},${Math.round(s.height)}`;
      const was = document.body.dataset["linkSettle"];
      const streak = was === key ? Number(document.body.dataset["linkStreak"] ?? 0) + 1 : 0;
      document.body.dataset["linkSettle"] = key;
      document.body.dataset["linkStreak"] = String(streak);
      return streak >= 2;
    }, null, { polling: 600, timeout: 30_000 });
    return page;
  }

  // A finger on a touch screen: a tap on the linked world's card lands on the map under it, the sheet's buttons take
  // taps, and a drag pans the map with the pin staying on the city's origin.
  async function touchThrough(page: Page, layout: string): Promise<void> {
    const hits = await page.evaluate(() => {
      const centre = (el: Element) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] as const; };
      const [cx, cy] = centre(document.querySelector(".street-link-away")!);
      const button = [...document.querySelectorAll<HTMLElement>(".v33-link-sheet footer button")].find((el) => el.offsetWidth > 0)!;
      const [bx, by] = centre(button);
      return { card: !document.elementFromPoint(cx, cy)?.closest(".street-link-marks"), button: document.elementFromPoint(bx, by)?.closest("button") === button, at: [cx, cy] };
    });
    assert.ok(hits.card, `${layout}: the linked world's card lets a tap through to the map`);
    assert.ok(hits.button, `${layout}: no mark covers the sheet's buttons`);
    const before = await page.locator(".orbit-pane").getAttribute("data-camera");
    const cdp = await page.context().newCDPSession(page);
    const [x, y] = hits.at as [number, number];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let step = 1; step <= 6; step++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - step * 6, y: y + step * 2 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    await page.waitForFunction((was) => document.querySelector<HTMLElement>(".orbit-pane")?.dataset["camera"] !== was, before, { timeout: 15_000 });
    // The pin follows the drag: it stays on the origin as the camera now projects it, or hides once the drag takes it
    // out of the clear part.
    await page.waitForFunction(() => {
      const space = document.querySelector<HTMLElement>(".orbit-space")!.getBoundingClientRect(), layer = document.querySelector<HTMLElement>(".street-link-marks")!;
      if (layer.hidden) return true;
      const [, , scale, ox, oy, , ry, , , dy] = document.querySelector<HTMLElement>(".orbit-pane")!.dataset["camera"]!.split(" ").map(Number) as number[];
      const pin = document.querySelector(".street-link-pin")!.getBoundingClientRect();
      return Math.hypot(pin.left + pin.width / 2 - space.left - ox! - 0.4 * ry! * scale!, pin.top + pin.height / 2 - space.top - oy! - 0.4 * dy! * scale!) < 2;
    }, null, { timeout: 15_000 });
  }

  for (const [layout, [width, height]] of Object.entries(LAYOUTS)) {
    test(`${layout}: the pin, line and cards follow the real cities and stay clear of every control`, { timeout: 180_000 }, async () => {
      const page = await open(width, height, true);
      try {
        const marks = page.getByRole("group", { name: "Linked world on the map" });
        await marks.getByText("Berlin · 576 km E (Linked)").waitFor();
        // A 320 pixel phone has room beside its sheet for the linked world's card only; the sheet says the link is active.
        if (width >= 390) await marks.getByText("Link active · Hourly").waitFor();
        const read = await page.evaluate(() => {
          const space = document.querySelector<HTMLElement>(".orbit-space")!.getBoundingClientRect();
          const [w, h, scale, ox, oy, rx, ry, rz, dx, dy, dz] = document.querySelector<HTMLElement>(".orbit-pane")!.dataset["camera"]!.split(" ").map(Number) as number[];
          const project = ([x, y, z]: number[]) => [space.left + ox! + (x! * rx! + y! * ry! + z! * rz!) * scale!, space.top + oy! + (x! * dx! + y! * dy! + z! * dz!) * scale!];
          const pin = document.querySelector(".street-link-pin")!.getBoundingClientRect(), line = document.querySelector(".street-link-line line")!;
          const box = (el: Element) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
          const shown = (el: Element) => el.getBoundingClientRect().width > 0;
          const parts = [...document.querySelectorAll(".street-link-card, .street-link-chips")].filter(shown);
          const controls = [".v33-link-sheet", ".world-hud", ".map-dock", ".live-mount > *", ".v33-tools-host > *", "header.topbar"]
            .flatMap((selector) => [...document.querySelectorAll(selector)]).filter(shown);
          return {
            size: [w, h], pin: [pin.left + pin.width / 2, pin.top + pin.height / 2], origin: project([0, 0.4, 0]),
            east: project([100, 0.4, 0]), north: project([0, 0.4, -100]),
            line: ["x1", "y1", "x2", "y2"].map((k) => Number(line.getAttribute(k))),
            parts: parts.map((el) => ({ name: el.className.toString(), ...box(el) })),
            controls: controls.map((el) => ({ name: el.className.toString().slice(0, 30), ...box(el) })),
            view: [innerWidth, innerHeight],
          };
        });
        // The pin is the city's map origin (the Dam) exactly where the camera draws it.
        assert.ok(Math.hypot(read.pin[0]! - read.origin[0]!, read.pin[1]! - read.origin[1]!) < 2, `${layout}: pin ${read.pin} at ${read.origin}`);
        // The line runs from the pin along Berlin's real bearing, turned onto the screen by the same camera.
        const b = bearing(DAM, MITTE) * Math.PI / 180;
        const want = Math.atan2(Math.cos(b) * (read.north[1]! - read.origin[1]!) + Math.sin(b) * (read.east[1]! - read.origin[1]!),
          Math.cos(b) * (read.north[0]! - read.origin[0]!) + Math.sin(b) * (read.east[0]! - read.origin[0]!));
        const [x1, y1, x2, y2] = read.line as [number, number, number, number], got = Math.atan2(y2 - y1, x2 - x1);
        assert.ok(Math.abs(Math.atan2(Math.sin(got - want), Math.cos(got - want))) < 0.03, `${layout}: line ${got} against ${want}`);
        const meets = (a: { left: number; top: number; right: number; bottom: number }, c: typeof a) =>
          a.left < c.right - 0.5 && c.left < a.right - 0.5 && a.top < c.bottom - 0.5 && c.top < a.bottom - 0.5;
        assert.ok(read.parts.some((part) => part.name.includes("street-link-away")), `${layout}: the linked world's card shows`);
        for (const part of read.parts) {
          assert.ok(part.left >= 0 && part.top >= 0 && part.right <= read.view[0]! && part.bottom <= read.view[1]!, `${layout}: ${part.name} on screen`);
          for (const control of read.controls) assert.ok(!meets(part, control), `${layout}: ${part.name} under ${control.name}`);
          for (const other of read.parts) if (other !== part) assert.ok(!meets(part, other), `${layout}: ${part.name} over ${other.name}`);
        }
        if (width < 1000) await touchThrough(page, layout);
      } finally {
        await page.close();
      }
    });
  }

  test("a link its receiver has not allowed shows as pending, with no delivery and no update time", { timeout: 180_000 }, async () => {
    const page = await open(1440, 900, false);
    try {
      const marks = page.getByRole("group", { name: "Linked world on the map" });
      await marks.getByText("Link pending · Not approved").waitFor();
      const text = await marks.innerText();
      assert.match(text, /Waiting for Berlin to accept/);
      assert.doesNotMatch(text, /Link active|Sends weather|Receives weather|\d{1,2}:\d{2}/);
      // Closing the sheet takes the marks away.
      await page.getByRole("button", { name: "Close Linked simulations" }).click();
      await marks.waitFor({ state: "hidden" });
    } finally {
      await page.close();
    }
  });
});
