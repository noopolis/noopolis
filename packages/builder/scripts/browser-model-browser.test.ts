// A real model in the browser, end to end: find it on the Hugging Face Hub from Settings > Providers, install it
// (a real download, under 1 GB, into a fresh profile's cache), give it to an LLM agent and let the agent take its
// turns while the city clock runs. It needs the network and a GPU, so it runs only with NOOPOLIS_BROWSER_MODEL=1.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { test } from "vitest";
import { driver, launchChromeProfile } from "./chrome-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const MODEL = process.env.NOOPOLIS_BROWSER_MODEL_ID ?? "onnx-community/Qwen2.5-0.5B-Instruct";
const SHOTS = process.env.NOOPOLIS_SHOTS ?? tmpdir();
const shot = (name: string): string => path.join(SHOTS, name);

test("an agent takes real turns on a browser model installed from the Hub", { skip: !driver || process.env.NOOPOLIS_BROWSER_MODEL !== "1", timeout: 1_800_000 }, async (t) => {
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

  await page.getByRole("button", { name: "Settings" }).first().click();
  await page.getByRole("tab", { name: "Providers" }).click();
  await page.getByRole("searchbox", { name: "Search the Hugging Face Hub" }).fill(MODEL.split("/")[1] ?? MODEL);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("button", { name: "Choose " + MODEL, exact: true }).click();
  const row = page.locator("[data-hub-model='" + MODEL + "']");
  assert.equal(await row.getByRole("combobox", { name: "Quantization of " + MODEL }).inputValue(), "q4");
  await row.getByRole("button", { name: "Install" }).click();
  await row.locator("[data-install-progress]").waitFor({ timeout: 60000 });
  const installed = page.locator("[data-installed-model='" + MODEL + "']:not([data-cached='checking'])");
  await installed.waitFor({ timeout: 1_200_000 });
  assert.equal(await installed.getAttribute("data-cached"), "true");
  await page.locator("#dialog").screenshot({ path: shot("providers-installed-1280.png") });
  await page.getByRole("button", { name: "Done" }).click();

  const openProfile = async (): Promise<void> => {
    await page.getByRole("button", { name: "Find a place" }).click();
    await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill(thinker.name);
    await page.locator(".place-finder-result[data-type='agent'][data-place-id='" + thinker.id + "']").click();
    await page.locator("#inspector button[data-action='tab'][data-id='memory']").click();
  };
  await openProfile();
  await page.getByRole("tab", { name: "LLM agent" }).click();
  await page.getByRole("combobox", { name: "Model", exact: true }).selectOption("transformers-js/" + MODEL);
  await page.reload();
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
  await openProfile();
  await page.getByRole("button", { name: "Open mind run" }).click();
  const before = Number(await page.locator(".orbit-pane").getAttribute("data-live-tick"));
  const started = Date.now();
  await page.getByRole("button", { name: "Start mind run" }).click();
  // The agent's first act is its own decision: a walk (world_go) or staying put with its reply.
  const line = page.locator("[data-mind-lines] li", { hasText: thinker.name });
  await line.first().waitFor({ timeout: 600_000 }).catch(async (error: unknown) => {
    throw Error(String(error) + " note: " + await page.locator("form[aria-label='Mind run']").getAttribute("data-mind-note"));
  });
  const acted = await line.first().innerText();
  const after = Number(await page.locator(".orbit-pane").getAttribute("data-live-tick"));
  const where = await page.locator("#inspector [data-mind-now]").getAttribute("data-state");
  await writeFile(shot("browser-model-result.json"), JSON.stringify({ model: MODEL, acted, ticks: [before, after], where, seconds: Math.round((Date.now() - started) / 1000) }, null, 2));
  await line.first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: shot("browser-model-agent-1280.png"), animations: "disabled" });
  assert.ok(after > before, before + " -> " + after);
});
