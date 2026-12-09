import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import type { Page } from "playwright-core";
import { startNoopolis } from "../server/server.ts";
import type { Society } from "@noopolis/model";
import { closed, driver, launch, type Box } from "./browser.ts";
import { FORMAT } from "@noopolis/model";
import { projectFromTemplate, registryTemplate } from "@noopolis/builder/presets";

const bounds = (page: Page): Promise<Record<string, Box>> =>
  page.locator(".orbit-hit:visible").evaluateAll((nodes: HTMLElement[]) =>
    Object.fromEntries(
      nodes.map((el) => {
        const r = el.getBoundingClientRect();
        return [el.dataset.orbitId, { x: r.x, y: r.y, w: r.width, h: r.height }];
      }),
    ),
  );
const close = (actual: number | undefined, expected: number | undefined) =>
  assert.ok(Math.abs((actual ?? NaN) - (expected ?? NaN)) < 1, actual + " should be near " + expected);

test(
  "the canvas opens on the panels, Command pans mid-drag, and wheel zoom enters and leaves the chosen roster",
  { skip: !driver, timeout: 60_000 },
  async (t) => {
    const folder = await mkdtemp(path.join(tmpdir(), "noopolis-canvas-"));
    t.onTestFinished(() => rm(folder, { recursive: true, force: true }));
    const s = projectFromTemplate(registryTemplate("organization/amsterdam-assembly")) as Society;
    s.sceneRenderer = "hierarchy";
    await writeFile(path.join(folder, "noopolis.json"), JSON.stringify({ format: FORMAT, society: s }));
    const { server, url } = await startNoopolis({ folder });
    const browser = await launch();
    t.onTestFinished(async () => {
      await browser.close();
      await closed(server);
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto(new URL("canvas?project=" + s.id + "#2d", url).href);
    await page.locator(".group-summary").first().waitFor();
    for (const [width, height] of [
      [390, 844],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      const panels = page.locator('[data-frame="amsterdam-assembly"] [data-frame]');
      assert.equal(await panels.count(), 8);
      const zoom = await page.locator("[data-zoom]").innerText();
      // Eight panels fit a phone at 64%; the checks below hold every panel in view with its title whole.
      assert.ok(parseInt(zoom) >= 60, "fit zoom at " + width + " px is " + zoom);
      const rootTitle = page.locator('[data-frame="amsterdam-assembly"] > .group-head .group-title b');
      assert.ok(await rootTitle.evaluate((el: HTMLElement) => el.scrollWidth <= el.clientWidth + 1));
      assert.ok(
        await panels.evaluateAll((els: HTMLElement[]) =>
          els.every((el) => {
            const b = el.getBoundingClientRect(),
              view = el.closest(".viewport")?.getBoundingClientRect();
            const title = el.querySelector(".group-title b");
            return (
              !!view && !!title &&
              b.left >= view.left &&
              b.right <= view.right &&
              b.top >= view.top &&
              b.bottom <= view.bottom &&
              title.scrollWidth <= title.clientWidth + 1 &&
              /^\d+ agents$/.test(el.querySelector(".group-summary span")?.textContent ?? "")
            );
          }),
        ),
      );
    }
    const deWallenCount = s.people.filter((p) => p.teamIds?.includes("de-wallen")).length;
    await page.getByRole("button", { name: "Open De Wallen", exact: true }).click();
    assert.equal(await page.locator(".actor").count(), deWallenCount);
    await page.getByRole("button", { name: "Back to Stopera Public Hearing", exact: true }).click();
    assert.equal(await page.locator(".group-summary").count(), 8);
    // The inspector floats over the world's right side; close it so every panel can be reached.
    await page.getByRole("button", { name: "Close inspector", exact: true }).click();
    await page.locator("#inspector").waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "World", exact: true }).click();
    const models = page.locator("[data-orbit-id]"),
      cam = page.locator(".orbit-space");
    assert.equal(await models.count(), 9);
    assert.equal(await page.locator(".orbit-hit.is-person, .cast-strip").count(), 0);
    const initial = await bounds(page),
      area = await cam.boundingBox(),
      tools = await page.locator(".orbit-tools").boundingBox();
    assert.ok(area && tools);
    // The world tools sit in the left dock inside the view.
    assert.ok(tools.x >= area.x && tools.x + tools.width <= area.x + area.width);
    const pan = page.getByRole("button", { name: "Pan", exact: true }),
      orbit = page.getByRole("button", { name: "Orbit", exact: true });
    assert.equal(await pan.getAttribute("aria-pressed"), "true");
    // The rightmost bare stretch of world, clear of the inspector and the docks floating over the view.
    const y = area.y + area.height * 0.55;
    const x = await page.evaluate(([from, to, py]) => {
      for (let px = from; px > to; px -= 20) {
        const el = document.elementFromPoint(px, py);
        if (el?.closest(".orbit-space") && !el.closest("button, [data-orbit-id]")) return px;
      }
      return NaN;
    }, [area.x + area.width - 140, area.x + 140, y] as const);
    assert.ok(Number.isFinite(x), "the world has bare ground to drag");
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 41, y + 26, { steps: 3 });
    const panned = await bounds(page);
    for (const [id, rect] of Object.entries(initial)) {
      close(panned[id]?.x, rect.x + 41);
      close(panned[id]?.y, rect.y + 26);
      close(panned[id]?.w, rect.w);
    }
    await page.keyboard.down("Meta");
    assert.equal(await orbit.getAttribute("aria-pressed"), "true");
    await page.mouse.move(x + 85, y + 36, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up("Meta");
    assert.equal(await cam.getAttribute("data-mode"), "pan");
    const rotated = await bounds(page);
    const span = (view: Record<string, Box>) => (view.centrum?.x ?? NaN) - (view["amsterdam-assembly"]?.x ?? NaN);
    assert.ok(Math.abs(span(rotated) - span(panned)) > 15);
    await page.getByRole("button", { name: "Fit view", exact: true }).first().click();
    const restored = await bounds(page);
    for (const [id, rect] of Object.entries(initial)) {
      close(restored[id]?.x, rect.x);
      close(restored[id]?.y, rect.y);
    }
    await pan.click();
    assert.equal(await cam.getAttribute("data-mode"), "pan");
    await orbit.click();
    const target = restored.centrum;
    assert.ok(target);
    await page.mouse.move(target.x + target.w / 2, target.y + target.h / 2);
    const settle = () =>
      page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    for (let i = 0; i < 20 && !(await page.locator(".orbit-hit.is-person").count()); i++) {
      await page.mouse.wheel(0, -120);
      await settle();
    }
    assert.equal(await page.locator(".orbit-path [aria-current]").innerText(), s.teams.find((team) => team.id === "centrum")?.name);
    const ids = new Set(s.people.filter((p) => p.teamIds?.includes("centrum")).map((p) => p.id));
    for (const id of await page
      .locator(".orbit-hit.is-person canvas")
      .evaluateAll((els: HTMLElement[]) => els.map((el) => el.dataset.robot ?? "")))
      assert.ok(ids.has(id));
    assert.ok((await page.locator(".orbit-hit.is-person canvas:visible").count()) > 0);
    for (let i = 0; i < 16 && (await page.locator(".orbit-hit.is-person").count()); i++) {
      await page.mouse.wheel(0, 120);
      await settle();
    }
    assert.equal(await models.count(), 9);
    assert.equal(await page.locator(".orbit-hit.is-person").count(), 0);
    await page.locator('[data-orbit-id="centrum"]').press("Enter");
    assert.equal(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.orbitId), "centrum");
    await page.evaluate(() => {
      location.hash = "#2d";
    });
    await page.locator(".viewport").waitFor();
    await page.evaluate(() => {
      location.hash = "#3d";
    });
    await cam.waitFor();
    assert.deepEqual(errors, []);
  },
);
