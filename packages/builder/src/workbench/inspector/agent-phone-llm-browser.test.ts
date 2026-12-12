// An LLM agent's Phone tab in Amsterdam, on the local model: Anneke de Vries thinks on a real model, and the
// messages she sends over the in-browser Moltnet (to Wim Jansen, across town) show in her Chats with no copy. It needs the local model server,
// so it runs only when NOOPOLIS_LOCAL_MODEL names its OpenAI-style base URL. NOOPOLIS_SHOTS=<folder> saves the shots.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import type { Page } from "playwright-core";
import { emptyWorkspace, setPhone, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace, technicalDetails } from "../../../scripts/workspace-driver.ts";

const app = new URL("../../../dist/offline.html", import.meta.url);
const baseUrl = process.env["NOOPOLIS_LOCAL_MODEL"];
const MODEL = "qwen3:4b-instruct-2507-q4_K_M";
const shots = process.env["NOOPOLIS_SHOTS"];
const ID = "anneke-de-vries", NAME = "Anneke de Vries";

const providers = (url: string): Record<string, string> => ({
  "noopolis-providers": JSON.stringify({
    memorySearch: "",
    providers: [{ id: "ollama", type: "endpoint", label: "Ollama", baseUrl: url, models: [{ id: MODEL, kind: "chat" }] }],
  }),
});

const openTab = (page: Page, id: string): Promise<void> => page.locator(`#inspector button[data-action='tab'][data-id='${id}']`).dispatchEvent("click");

async function select(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Find a place" }).click();
  await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill(NAME);
  await page.locator(`.place-finder-result[data-type='agent'][data-place-id='${ID}']`).click();
  await page.locator(`#inspector[data-entity='${ID}']`).waitFor();
}

test("an Amsterdam LLM agent's real Moltnet messages show in her Phone tab", { skip: !driver || !baseUrl, timeout: 900000 }, async (t) => {
  assert.ok(baseUrl);
  const project = validateSociety(registryDocument("society/amsterdam"));
  const anneke = project.people.find((p) => p.id === ID);
  assert.ok(anneke, "Anneke lives in Amsterdam");
  const wim = project.people.find((p) => p.id === "wim-jansen");
  assert.ok(wim, "Wim Jansen lives across town");
  // A phone message needs a phone: both carry one, and she means to write to someone who is not at home with her.
  setPhone(anneke, true);
  setPhone(wim, true);
  anneke.goal = "Text Wim Jansen on your phone (Moltnet) to ask him to dinner tonight, then answer anyone who writes to you.";
  project.liveSession = { ...project.liveSession, speed: 30 };
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const url = new URL(app);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  url.hash = "world";
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] }, {}, { ...providers(baseUrl), ...technicalDetails });
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 120000 });

  // Promote her to an LLM agent on the local model; the choice is saved, so the run after the reload uses it.
  await select(page);
  await openTab(page, "memory");
  await page.locator(`section[aria-label='Mind of ${NAME}']`).waitFor({ timeout: 60000 });
  await page.getByRole("tab", { name: "LLM agent" }).click();
  await page.locator(".mind-profile[data-mind-body='llm']").waitFor();
  const pause = page.getByRole("button", { name: "Pause live simulation" });
  if (await pause.count()) await pause.click();
  await page.locator("#mind-model").selectOption("ollama/" + MODEL);
  await page.locator("#inspector [data-needs-model]").waitFor({ state: "detached" });
  await page.reload();
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 120000 }).catch(async (error: unknown) => {
    if (shots) await page.screenshot({ path: join(shots, "debug-amsterdam-reload.png") });
    const dock = await page.locator(".live-dock").evaluate((el) => JSON.stringify(el.dataset)).catch(() => "no dock");
    await page.getByRole("button", { name: "Show session activity" }).click().catch(() => undefined);
    const issue = await page.locator(".activity-alert").first().innerText({ timeout: 10000 }).catch(() => "no alert");
    throw Error("RELOAD " + dock + " ISSUE " + issue + " " + String(error).slice(0, 200));
  });

  // Her Phone tab while the world plays: the run's own messages land in her Moltnet chats.
  await select(page);
  await openTab(page, "phone");
  await page.locator(".phone-mirror").waitFor();
  const play = page.getByRole("button", { name: "Play live simulation" });
  if (await play.count()) await play.click();
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".agent-phone")?.dataset["run"]) > 0, undefined, { timeout: 480000, polling: 1000 })
    .catch(async (error: unknown) => {
      if (shots) await page.screenshot({ path: join(shots, "debug-amsterdam-wait.png") });
      const dock = await page.locator(".live-dock").evaluate((el) => JSON.stringify(el.dataset));
      await openTab(page, "live");
      const live = await page.locator("#inspector").innerText().then((t) => t.slice(0, 1200));
      throw Error("WAIT " + dock + " LIVE " + live + " " + String(error).slice(0, 120));
    });
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  await page.getByRole("tablist", { name: "Phone sections" }).getByRole("tab", { name: "Chats" }).click();
  await page.locator(".moltnet-room").first().click();
  await page.locator(".moltnet-messages li[data-source='run']").first().waitFor();
  if (shots) {
    await mkdir(shots, { recursive: true });
    await page.screenshot({ path: join(shots, "11-amsterdam-llm-world.png") });
    await page.locator("#inspector").screenshot({ path: join(shots, "12-amsterdam-llm-chats.png") });
  }
});
