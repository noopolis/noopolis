// Real models in the browser, end to end, on both engines: install one from Settings > Providers (a real download
// into a fresh profile's cache: a Transformers.js model found on the Hugging Face Hub, a WebLLM model from its
// catalog), give it to an LLM agent, and let the agent decide while the city clock runs. The agent must walk to the
// place it chose. It needs the network and a GPU, so it runs only with NOOPOLIS_BROWSER_MODEL=1 (or the engine name).
import { benchmarkTimer } from "./benchmark-driver.ts";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { test } from "vitest";
import { driver, launchChromeProfile } from "./chrome-driver.ts";
import { ENGINES, installFromProviders, SHOTS, wantsEngine } from "./model-install-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const shot = (name: string): string => path.join(SHOTS, name);

for (const source of ENGINES) {
  const skip = !driver || !wantsEngine(source.engine);
  test("an agent on a " + source.engine + " model installed in the browser walks where it decided", { skip, timeout: 1_800_000 }, async (t) => {
    const { registryDocument } = await import("../src/simulation/catalog/index.ts");
    const project = validateSociety(registryDocument("skin/metropolis"));
    project.liveSession = { ...project.liveSession, speed: 30 };
    const thinker = project.people[2];
    assert.ok(thinker);
    const profile = await mkdtemp(path.join(tmpdir(), "noopolis-model-"));
    const browser = await launchChromeProfile(profile, { args: ["--enable-unsafe-webgpu"] });
    t.onTestFinished(async () => { await browser.close(); await rm(profile, { recursive: true, force: true }); });
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1280, height: 860 });
    const url = new URL("../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
    await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
    await installFromProviders(page, source);
    await page.locator("#dialog").screenshot({ path: shot("providers-installed-" + source.engine + "-1280.png") });
    await page.getByRole("button", { name: "Done" }).click();

    const openProfile = async (): Promise<void> => {
      await page.getByRole("button", { name: "Find a place" }).click();
      await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill(thinker.name);
      await page.locator(".place-finder-result[data-type='agent'][data-place-id='" + thinker.id + "']").click();
      await page.locator("#inspector button[data-action='tab'][data-id='memory']").dispatchEvent("click");
    };
    await openProfile();
    await page.getByRole("tab", { name: "AI model" }).click();
    await page.getByRole("combobox", { name: "Model", exact: true }).selectOption(source.provider + "/" + source.model);
    await page.reload();
    await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
    await openProfile();
    await page.locator("#inspector button[data-action='tab'][data-id='live']").dispatchEvent("click");
    // The mind wakes on its own while the session plays; its lines show in the clock panel's feed.
    const before = Number(await page.locator(".orbit-pane").getAttribute("data-live-tick"));
    const timer = benchmarkTimer();
    await page.getByRole("button", { name: "Show session activity" }).click();
    // The agent's walk is its own decision: the activity line names the place, and the body heads there.
    const walk = page.locator("[data-mind-lines] li", { hasText: thinker.name }).filter({ hasText: "walks to " });
    await walk.first().waitFor({ timeout: 600_000 }).catch(async (error: unknown) => {
      const lines = await page.locator("[data-mind-lines] li").allInnerTexts();
      throw Error(String(error) + " lines: " + JSON.stringify(lines) + " note: " + await page.locator(".live-dock").getAttribute("data-mind-note"));
    });
    const acted = await walk.first().innerText();
    const chosen = /walks to (.+?)(?:\s*\(|$)/m.exec(acted)?.[1]?.trim() ?? "";
    assert.ok(chosen, acted);
    // Polled every frame from the moment the line shows, so a short walk is still seen under way.
    const heading = await page.waitForFunction((place) => {
      const text = document.querySelector<HTMLElement>("#inspector [data-mind-now]")?.dataset["now"] ?? "";
      return text === "Walking to " + place || text === "At " + place ? text : false;
    }, chosen, { timeout: 60_000 }).then((found) => found.jsonValue(), async () => await page.locator("#inspector [data-mind-now]").getAttribute("data-now") ?? "");
    const after = Number(await page.locator(".orbit-pane").getAttribute("data-live-tick"));
    const result = { engine: source.engine, model: source.model, acted, chosen, heading, ticks: [before, after], seconds: timer && Math.round(timer() / 1000) };
    await writeFile(shot("browser-model-" + source.engine + ".json"), JSON.stringify(result, null, 2));
    await walk.first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: shot("browser-model-" + source.engine + "-walk-1280.png"), animations: "disabled" });
    assert.ok(heading === "Walking to " + chosen || heading === "At " + chosen, heading + " after " + acted);
    assert.ok(after > before, before + " -> " + after);
  });
}
