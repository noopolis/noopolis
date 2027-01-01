// A page that looks into a place, as a camera's does, asks the world to visit it and later to leave. Leaving puts back what
// the viewer looked at: the view, the part of the city it was of, and the address, which a reload opens.
import assert from "node:assert/strict";
import { onTestFinished, test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { driver, launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { VISIT_PLACE_EVENT } from "./street-area-frame.ts";

test("leaving a visited place shows the whole city again, or the neighbourhood the viewer was in, in the address too", { skip: !driver, timeout: 120_000 }, async () => {
  const project = gridSociety(8, { layout: "metropolis" });
  Object.assign(project, { sceneRenderer: "city", worldLayout: "city" });
  const places = project.teams.filter((team) => team.parentId && team.groupType === "Household"), place = places[0], area = place?.parentId;
  assert.ok(place && area && area !== project.id, "a home in a neighbourhood");
  const browser = await launchChrome();
  onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" }), errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  const url = new URL("../../../../../dist/offline.html", import.meta.url);
  url.search = new URLSearchParams({ page: "canvas", project: project.id }).toString();
  url.hash = "world";
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator(".city-pane[data-live-tick]").waitFor();
  const shown = () => page.evaluate(() => ({ scope: document.querySelector<HTMLElement>(".city-pane")?.dataset["cityScope"], place: new URL(location.href).searchParams.get("place") }));
  const visit = async (id: string | null, scope: string): Promise<void> => {
    await page.evaluate(([name, to]) => document.querySelector(".city-pane")?.dispatchEvent(new CustomEvent(String(name), { detail: { id: to } })), [VISIT_PLACE_EVENT, id] as const);
    await page.locator(`.city-pane[data-city-scope="${scope}"]`).waitFor({ timeout: 15_000 });
  };
  const whole = await shown();
  assert.deepEqual(whole, { scope: project.id, place: null });
  await visit(place.id, place.id);
  await visit(null, project.id);
  assert.deepEqual(await shown(), whole);
  await visit(area, area);
  const neighbourhood = await shown();
  await visit(place.id, place.id);
  await visit(null, area);
  assert.deepEqual(await shown(), neighbourhood);
  assert.deepEqual(errors, []);
});
