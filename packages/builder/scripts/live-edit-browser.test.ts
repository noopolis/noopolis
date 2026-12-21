// Editing one agent never restarts the run: the clock keeps counting up through export, mind, identity and routine
// edits, every other agent keeps going, and the edited agent shows each change.
import assert from "node:assert/strict";
import { emptyWorkspace, validateSociety, type Society } from "@noopolis/model";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { driver, launchChrome } from "./chrome-driver.ts";
import { openWithWorkspace, technicalDetails } from "./workspace-driver.ts";

async function society(): Promise<Society> {
  const { registryDocument } = await import("../src/simulation/catalog/index.ts");
  const loaded = validateSociety(registryDocument("skin/metropolis"));
  loaded.liveSession = { ...loaded.liveSession, speed: 30 };
  return loaded;
}

const tick = async (page: Page): Promise<number> => Number(await page.locator(".orbit-pane").getAttribute("data-live-tick"));

async function select(page: Page, id: string, name: string): Promise<void> {
  await page.getByRole("button", { name: "Find a place" }).click();
  await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill(name);
  await page.locator(".place-finder-result[data-type='agent'][data-place-id='" + id + "']").click();
  await page.locator("#inspector[data-entity='" + id + "']").waitFor();
}
// A tab that does not fit the panel sits under More, out of sight; its button still takes the press.
const tab = (page: Page, id: string): Promise<void> => page.locator("#inspector button[data-action='tab'][data-id='" + id + "']").dispatchEvent("click");

test("agent edits apply live without restarting the run", { skip: !driver, timeout: 300000 }, async () => {
  const project = await society();
  const [agent, other] = [project.people[2], project.people[3]];
  const trip = agent?.trips?.[0];
  if (!agent || !other || !trip) throw new Error("The fixture needs two agents and a trip.");
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const url = new URL("../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
    // The export runtime picker shows with technical details on (Settings > General).
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] }, {}, technicalDetails);
    await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
    // Every tick the world shows, in order: a restart would show a smaller one.
    await page.evaluate(() => {
      const pane = document.querySelector<HTMLElement>(".orbit-pane")!, seen: number[] = [];
      Object.assign(window, { seenTicks: seen });
      new MutationObserver(() => seen.push(Number(pane.dataset["liveTick"]))).observe(pane, { attributes: true, attributeFilter: ["data-live-tick"] });
    });
    const advances = async (label: string): Promise<void> => {
      const from = await tick(page);
      await page.waitForFunction((t) => Number(document.querySelector<HTMLElement>(".orbit-pane")?.dataset["liveTick"]) > t + 5, from, { timeout: 60000 });
      const seen = await page.evaluate(() => (window as unknown as { seenTicks: number[] }).seenTicks);
      assert.ok(seen.every((t, i) => i === 0 || t >= (seen[i - 1] ?? 0)), `${label} set the clock back: ${seen.join(" ")}`);
    };

    await select(page, other.id, other.name);
    await tab(page, "live");
    const otherBefore = Number(await page.locator("[data-mind-now]").getAttribute("data-tick"));
    await advances("the first ticks");

    await select(page, agent.id, agent.name);
    await tab(page, "memory");
    await page.locator("label", { hasText: "Narrator" }).getByRole("switch").click();
    await advances("the narrator voice");
    await page.getByLabel("Rules").selectOption("stochastic");
    await advances("the rules");
    await page.getByRole("tab", { name: "LLM agent" }).click();
    await advances("the body");
    assert.equal(await page.locator("[data-runtime]").getAttribute("data-runtime"), "daimon");

    await tab(page, "about");
    await page.getByLabel("Add a trait").fill("curious");
    await page.keyboard.press("Enter");
    await advances("a trait");

    await tab(page, "routine");
    await page.locator(".routine-edit-btn[data-id='" + trip.id + "']").first().click();
    await page.getByLabel("Leaves at").fill("08:40");
    await page.getByRole("button", { name: "Save trip" }).click();
    await advances("a trip");

    // The edited agent shows every change.
    await page.locator(".routine-block", { hasText: "08:40" }).first().waitFor();
    await tab(page, "about");
    await page.getByRole("listitem").filter({ hasText: "curious" }).first().waitFor();
    await tab(page, "memory");
    assert.equal(await page.locator(".mind-profile").getAttribute("data-mind-body"), "llm");
    assert.equal(await page.locator("[data-runtime]").getAttribute("data-runtime"), "daimon");
    assert.equal(await page.locator("label", { hasText: "Narrator" }).getByRole("switch").getAttribute("aria-checked"), "true");

    // The other agent was never sent back: its own view of the clock moved on with the city's.
    await select(page, other.id, other.name);
    await tab(page, "live");
    const otherAfter = Number(await page.locator("[data-mind-now]").getAttribute("data-tick"));
    assert.ok(otherAfter > otherBefore + 20, `the other agent stayed at tick ${otherAfter} from ${otherBefore}`);
    await advances("the whole run");
  } finally {
    await browser.close();
  }
});
