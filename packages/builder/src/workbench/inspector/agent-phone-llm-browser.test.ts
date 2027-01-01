// An LLM agent's Phone tab in Amsterdam: Anneke de Vries is promoted to an LLM agent, and what she sends over the
// in-browser Moltnet (a text to Wim Jansen across town, a post on the Agora) shows in her Chats and her Agora with no
// copy. By default she thinks on the scripted test model, which plays a short script; NOOPOLIS_LOCAL_MODEL=<base URL>
// runs her on the local model with a goal instead. NOOPOLIS_SHOTS=<folder> saves the shots.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "vitest";
import type { Page } from "playwright-core";
import { emptyWorkspace, setPhone, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { openPlaceFinder } from "../../../scripts/place-finder-driver.ts";
import { openPersonSection, type PersonSection } from "../../../scripts/sheet-driver.ts";
import { openWithWorkspace, technicalDetails, testProviders } from "../../../scripts/workspace-driver.ts";
import { closeUp, follow, turn } from "./agent-phone-test-support.ts";

const app = new URL("../../../dist/offline.html", import.meta.url);
const baseUrl = process.env["NOOPOLIS_LOCAL_MODEL"];
const MODEL = "qwen3:4b-instruct-2507-q4_K_M";
const shots = process.env["NOOPOLIS_SHOTS"];
const ID = "anneke-de-vries", NAME = "Anneke de Vries";

// The local model as Settings > Providers holds it. Its id must not be "local": Spawnfile keeps that provider name
// for models that declare their own endpoint.
const providers = (url: string): Record<string, string> => ({
  "noopolis-providers": JSON.stringify({
    memorySearch: "",
    providers: [{ id: "ollama", type: "endpoint", label: "Ollama", baseUrl: url, models: [{ id: MODEL, kind: "chat" }] }],
  }),
});
const SCRIPT = 'Script: say {"on":"phone","to":"@wim","text":"Dinner at ours tonight, Wim? Pieter is cooking."} | '
  + 'say {"on":"agora","text":"A morning off at home, the canal is quiet."}';

const openTab = (page: Page, id: PersonSection): Promise<void> => openPersonSection(page, id);

async function select(page: Page): Promise<void> {
  await openPlaceFinder(page);
  await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill(NAME);
  await page.locator(`.place-finder-result[data-type='agent'][data-place-id='${ID}']`).click();
  await page.locator(`#inspector[data-entity='${ID}']`).waitFor();
}

test("an Amsterdam LLM agent's real Moltnet messages show in her Phone tab", { skip: !driver, timeout: 900000 }, async (t) => {
  const project = validateSociety(registryDocument("society/amsterdam"));
  delete project.population; // the residents carry the phones; the crowd has none
  const anneke = project.people.find((p) => p.id === ID);
  assert.ok(anneke, "Anneke lives in Amsterdam");
  const wim = project.people.find((p) => p.id === "wim-jansen");
  assert.ok(wim, "Wim Jansen lives across town");
  // A phone message needs a phone: both carry one, and she means to write to someone who is not at home with her.
  setPhone(anneke, true);
  setPhone(wim, true);
  anneke.goal = "Text Wim Jansen on your phone (Moltnet) to ask him to dinner tonight, then answer anyone who writes to you.";
  if (!baseUrl) anneke.instructions = [anneke.instructions, SCRIPT].filter(Boolean).join("\n");
  // Start at home during a scheduled scroll. Only a real draft should put the phone in her hand.
  delete anneke.trips;
  project.liveSession = { ...project.liveSession, speed: 1, startMinute: 8 * 60 + 18 };
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const url = new URL(app);
  url.searchParams.set("page", "canvas");
  url.searchParams.set("project", project.id);
  url.hash = "world";
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] }, {}, { ...(baseUrl ? providers(baseUrl) : testProviders()), ...technicalDetails });
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 120000 });

  // Promote her to an LLM agent on the model; the choice is saved, so the run after the reload uses it.
  await select(page);
  await openTab(page, "memory");
  await page.locator(`section[aria-label='Mind of ${NAME}']`).waitFor({ timeout: 60000 });
  await page.getByRole("tab", { name: "LLM agent" }).click();
  await page.locator(".mind-profile[data-mind-body='llm']").waitFor();
  const pause = page.getByRole("button", { name: "Pause live simulation" });
  if (await pause.count()) await pause.click();
  await page.locator("#mind-model").selectOption(baseUrl ? "ollama/" + MODEL : "faux/faux-1");
  await page.locator("#inspector [data-needs-model]").waitFor({ state: "detached" });
  await page.reload();
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 120000 }).catch(async (error: unknown) => {
    if (shots) await page.screenshot({ path: join(shots, "debug-amsterdam-reload.png") });
    const dock = await page.locator(".live-dock").evaluate((el) => JSON.stringify(el.dataset)).catch(() => "no dock");
    await page.getByRole("button", { name: "Show session activity" }).click().catch(() => undefined);
    const issue = await page.locator(".activity-alert").first().innerText({ timeout: 10000 }).catch(() => "no alert");
    throw Error("RELOAD " + dock + " ISSUE " + issue + " " + String(error).slice(0, 200));
  });

  // Her Phone tab while the world plays: the run's own messages land in her Moltnet chats and her Agora.
  await select(page);
  await openTab(page, "phone");
  await page.locator(".phone-mirror").waitFor();
  const play = page.getByRole("button", { name: "Play live simulation" });
  if (!baseUrl) {
    // The script performs one task per wake. Let the same simulated minutes
    // pass while avoiding a wall-clock timeout between the text and the post.
    await page.locator(".v33-speed-trigger").click();
    await page.locator(".v33-speed-menu").getByText("10×", { exact: true }).click();
  }
  if (await play.count()) await play.click();
  if (!baseUrl) {
    await page.waitForFunction(() => {
      const mirror = document.querySelector<HTMLElement>(".phone-mirror");
      return mirror?.dataset["hold"] === "hand" && mirror.innerText.includes("Typing a message")
        && document.querySelector<HTMLElement>(".agent-phone")?.dataset["run"] === "0";
    }, undefined, { timeout: 90000 });
  }
  // The script texts Wim, then posts on the Agora: the world plays until both are in (a model needs only one).
  await page.waitForFunction((both) => {
    const phone = document.querySelector<HTMLElement>(".agent-phone")?.dataset;
    return Number(phone?.["run"]) > 0 && (!both || Number(phone?.["runPosts"]) > 0);
  }, !baseUrl, { timeout: baseUrl ? 480000 : 240000, polling: 1000 })
    .catch(async (error: unknown) => {
      if (shots) await page.screenshot({ path: join(shots, "debug-amsterdam-wait.png") });
      const dock = await page.locator(".live-dock").evaluate((el) => JSON.stringify(el.dataset));
      await openTab(page, "live");
      await page.locator("#inspector").getByRole("button", { name: "Tools", exact: true }).click().catch(() => undefined);
      const live = await page.locator("#inspector").innerText().then((t) => t.slice(0, 6000));
      throw Error("WAIT " + dock + " LIVE " + live + " " + String(error).slice(0, 120));
    });
  await page.getByRole("button", { name: "Pause live simulation" }).click();
  // Delivery and a post do not establish a continued hold or a scheduled call.
  if (!baseUrl) {
    assert.equal(await page.locator(".phone-mirror").getAttribute("data-hold"), "unknown");
    assert.match(await page.locator(".phone-mirror").innerText(), /Inbox preview/);
  }
  // A street tree hides her window from the default side: a quarter turn shows her facing the camera.
  await follow(page, NAME);
  await turn(page, 90);
  await closeUp(page, ID, shots, "11-amsterdam-llm-phone-close", 8);
  if (shots) await page.screenshot({ path: join(shots, "11-amsterdam-llm-world.png") });
  await page.getByRole("tablist", { name: "Phone sections" }).getByRole("tab", { name: "Chats" }).click();
  await page.locator(".moltnet-room").first().click();
  await page.locator(".moltnet-messages li[data-source='run']").first().waitFor();
  if (shots) await page.locator("#inspector").screenshot({ path: join(shots, "12-amsterdam-llm-chats.png") });
  if (baseUrl) return;
  // The script's text went to Wim on Moltnet, and its post stands in the Agora, both marked as the run's own.
  assert.match(await page.locator(".moltnet-thread").getAttribute("data-room") ?? "", /^anneke-de-vries--wim-jansen$/);
  assert.match(await page.locator(".moltnet-messages li[data-source='run']").first().innerText(), /Dinner at ours tonight/);
  await page.getByRole("tablist", { name: "Phone sections" }).getByRole("tab", { name: "Agora" }).click();
  const post = page.locator(".moltnet-post[data-source='run']").first();
  await post.waitFor({ timeout: 120000 });
  assert.match(await post.innerText(), /the canal is quiet/);
  if (shots) await page.locator("#inspector").screenshot({ path: join(shots, "13-amsterdam-llm-agora.png") });
});
