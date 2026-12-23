// Settings > Providers in the built app, headless: an OpenAI-compatible endpoint on a local mock server (its models
// listed, one ticked, an embedding model kept out of the chat pickers), the CORS hint, a hosted key test, the Hub
// and WebLLM finders, and an LLM agent that takes its turns on the endpoint and walks while the clock runs.
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { emptyWorkspace, STORAGE, validateSociety, type Society, type Workspace } from "@noopolis/model";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { designFiles } from "../src/simulation/export/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { openPlaceFinder } from "./place-finder-driver.ts";
import { openPersonSection } from "./sheet-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const KEY = "sk-ant-test-secret-do-not-log";
const MARKET = "east-market";
const SHOTS = process.env.NOOPOLIS_SHOTS ?? tmpdir();
const shot = (name: string): string => path.join(SHOTS, name);

interface Mock { url: string; chats: { tools: string[]; auth: string | undefined }[]; close: () => Promise<void> }

const body = async (request: IncomingMessage): Promise<string> => {
  let text = "";
  for await (const chunk of request) text += String(chunk);
  return text;
};

/** A local OpenAI-compatible server: two models, and a chat that walks to the market once, then answers. */
async function mockEndpoint(cors: boolean): Promise<Mock> {
  const chats: Mock["chats"] = [];
  const server: Server = createServer((request, response) => {
    if (cors) response.setHeader("access-control-allow-origin", "*").setHeader("access-control-allow-headers", "content-type, authorization");
    if (request.method === "OPTIONS") { response.writeHead(204).end(); return; }
    if (request.url === "/v1/models") { response.setHeader("content-type", "application/json").end(JSON.stringify({ data: [{ id: "mock-chat" }, { id: "mock-embed-text" }] })); return; }
    void body(request).then((text) => {
      const asked = JSON.parse(text) as { tools?: { function: { name: string } }[]; messages: { role: string }[] };
      chats.push({ tools: (asked.tools ?? []).map((tool) => tool.function.name), auth: request.headers.authorization });
      const first = asked.messages.every((message) => message.role !== "tool") && (asked.tools ?? []).some((tool) => tool.function.name === "go");
      const message = first
        ? { role: "assistant", content: null, tool_calls: [{ id: "go-1", type: "function", function: { name: "go", arguments: JSON.stringify({ to: MARKET }) } }] }
        : { role: "assistant", content: "Off to East Market." };
      response.setHeader("content-type", "application/json").end(JSON.stringify({ choices: [{ message }] }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/v1", chats, close: () => new Promise((resolve) => server.close(() => resolve())) };
}

async function society(): Promise<Society> {
  const { registryDocument } = await import("../src/simulation/catalog/index.ts");
  const loaded = validateSociety(registryDocument("skin/metropolis"));
  loaded.liveSession = { ...loaded.liveSession, speed: 30 };
  return loaded;
}

async function providersTab(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Settings" }).first().click();
  await page.getByRole("tab", { name: "Providers" }).click();
  await page.locator(".providers-panel").waitFor();
}

async function routeHub(page: Page): Promise<void> {
  await page.route("https://huggingface.co/api/models?**", (route) => route.fulfill({ json: [
    { id: "onnx-community/Qwen2.5-0.5B-Instruct", downloads: 51132, likes: 70 }, { id: "HuggingFaceTB/SmolLM2-135M-Instruct", downloads: 30000, likes: 90 },
  ] }));
  await page.route("https://huggingface.co/api/models/onnx-community/Qwen2.5-0.5B-Instruct/tree/main", (route) => route.fulfill({ json: [
    { type: "directory", path: "onnx" },
  ] }));
  await page.route("https://huggingface.co/api/models/onnx-community/Qwen2.5-0.5B-Instruct/tree/main/onnx", (route) => route.fulfill({ json: [
    { path: "onnx/model_q4f16.onnx", size: 483e6 }, { path: "onnx/model_q4.onnx", size: 786e6 }, { path: "onnx/model_quantized.onnx", size: 512e6 }, { path: "onnx/model.onnx", size: 1994e6 },
  ] }));
  await page.route("https://huggingface.co/api/models/mlc-ai/**", (route) => route.fulfill({ json: [{ type: "file", size: 600e6 }, { type: "file", size: 1e6 }] }));
}

test("providers: endpoints, hosted keys and browser finders feed the agent model picker", { skip: !driver, timeout: 300000 }, async (t) => {
  const open = await mockEndpoint(true);
  const blocked = await mockEndpoint(false);
  t.onTestFinished(async () => { await open.close(); await blocked.close(); });
  const project = await society();
  const thinker = project.people[2];
  assert.ok(thinker);
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  await routeHub(page);
  await page.route("https://api.anthropic.com/v1/models", (route) => route.fulfill({ json: { data: [] } }));
  await page.route("http://localhost:11434/**", (route) => route.abort("connectionrefused"));
  const url = new URL("../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });

  // Nothing configured: the recommended browser model is offered.
  await providersTab(page);
  await page.locator(".providers-panel[data-providers-chat='0'] [data-recommended-model]").waitFor();
  await page.locator("[data-hub-model='onnx-community/Qwen2.5-0.5B-Instruct']").waitFor();
  await page.getByRole("button", { name: "Choose onnx-community/Qwen2.5-0.5B-Instruct" }).click();
  const quantization = page.getByRole("combobox", { name: "Quantization of onnx-community/Qwen2.5-0.5B-Instruct" });
  await quantization.waitFor();
  assert.match(await quantization.innerText(), /q4f16 · 483 MB[\s\S]*q8 · 512 MB/);
  assert.equal(await quantization.inputValue(), "q4");
  await page.locator("#dialog").screenshot({ path: shot("providers-browser-1280.png") });
  await page.getByRole("combobox", { name: "Catalog" }).selectOption("webllm");
  await page.getByRole("searchbox", { name: "Search the WebLLM catalog" }).fill("qwen2.5 0.5b");
  await page.locator("[data-webllm-model='Qwen2.5-0.5B-Instruct-q4f16_1-MLC']", { hasText: "601 MB download" }).waitFor();
  await page.locator("#dialog").screenshot({ path: shot("providers-webllm-1280.png") });

  // A blocked endpoint explains CORS; the open one lists its models.
  await page.getByRole("tab", { name: "Custom / Endpoint" }).click();
  await page.getByRole("button", { name: "Connect" }).click();
  await page.locator("[data-endpoint-error='cors']", { hasText: "OLLAMA_ORIGINS=\"*\" ollama serve" }).waitFor();
  await page.locator("#dialog").screenshot({ path: shot("providers-cors-1280.png") });
  await page.getByRole("combobox", { name: "Server" }).selectOption("custom");
  await page.getByRole("textbox", { name: "Name" }).fill("Mock");
  await page.getByRole("textbox", { name: "Base URL" }).fill(open.url);
  await page.getByRole("button", { name: "Connect" }).click();
  await page.locator("[data-endpoint='mock'][data-endpoint-models='2']").waitFor();
  await page.getByRole("checkbox", { name: "mock-chat" }).check();
  await page.getByRole("checkbox", { name: "mock-embed-text" }).check();
  await page.locator(".providers-panel[data-providers-chat='1'][data-providers-embedding='1']").waitFor();
  await page.locator("#dialog").screenshot({ path: shot("providers-endpoint-1280.png") });
  await page.getByRole("tab", { name: "Memory" }).click();
  await page.getByRole("combobox", { name: "Memory search model" }).selectOption("mock/mock-embed-text");
  await page.locator("[data-memory-search='mock/mock-embed-text']").waitFor();
  await page.getByRole("tab", { name: "Providers" }).click();

  // A hosted key is tested, saved, and its models ticked.
  await page.getByRole("tab", { name: "Hosted" }).click();
  await page.locator("[data-hosted='anthropic'] .providers-toggle").click();
  await page.getByLabel("Anthropic key").fill(KEY);
  await page.locator("[data-hosted='anthropic']").getByRole("button", { name: "Test" }).click();
  await page.locator("[data-key-test='ok']").waitFor();
  await page.locator("[data-hosted='anthropic']").getByRole("button", { name: "Save" }).click();
  await page.getByRole("checkbox", { name: "claude-haiku-4-5", exact: true }).check();
  await page.locator(".providers-panel[data-providers-chat='2']").waitFor();
  await page.locator("#dialog").screenshot({ path: shot("providers-hosted-1280.png") });
  await page.getByRole("button", { name: "Done" }).click();

  // The agent picker lists the chat models only; the agent runs on the endpoint model.
  await openPlaceFinder(page);
  await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill(thinker.name);
  await page.locator(".place-finder-result[data-type='agent'][data-place-id='" + thinker.id + "']").click();
  await openPersonSection(page, "memory");
  await page.getByRole("tab", { name: "AI model" }).click();
  const picker = page.getByRole("combobox", { name: "Model", exact: true });
  const options = await picker.locator("option").allInnerTexts();
  assert.deepEqual(options, ["No model", "mock-chat · Mock", "claude-haiku-4-5 · Anthropic"]);
  await picker.selectOption("mock/mock-chat");
  // The world takes a body that steers itself when it starts, as after the user reloads.
  await page.reload();
  await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
  await openPlaceFinder(page);
  await page.getByRole("combobox", { name: "Search places, agents and vehicles" }).fill(thinker.name);
  await page.locator(".place-finder-result[data-type='agent'][data-place-id='" + thinker.id + "']").click();
  await openPersonSection(page, "memory");
  await page.locator(".mind-profile[data-mind-body='llm']").waitFor();
  // The mind wakes on its own while the session plays: there is no run to start.
  const before = Number(await page.locator(".orbit-pane").getAttribute("data-live-tick"));
  await openPersonSection(page, "live");
  const now = page.locator("#inspector [data-mind-now]");
  await now.and(page.locator("[data-to='" + MARKET + "'], [data-place='" + MARKET + "']")).waitFor({ timeout: 90000 }).catch(async (error: unknown) => {
    throw Error(String(error) + " " + JSON.stringify(open.chats) + " " + await page.locator(".live-dock").getAttribute("data-mind-note"));
  });
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.locator("[data-mind-lines]", { hasText: "walks to East Market" }).waitFor({ timeout: 30000 });
  await page.screenshot({ path: shot("providers-agent-endpoint-1280.png"), animations: "disabled" });
  assert.ok(Number(await page.locator(".orbit-pane").getAttribute("data-live-tick")) > before);
  assert.ok(open.chats.some((chat) => chat.tools.includes("go") && chat.auth === undefined), JSON.stringify(open.chats));

  // The project keeps only the model id: no key and no endpoint reach the export.
  const saved = await page.evaluate((key) => localStorage.getItem(key) ?? "", STORAGE);
  const exported = (JSON.parse(saved) as Workspace).societies.find((s) => s.id === project.id);
  assert.ok(exported);
  const files = Object.values(designFiles(validateSociety(exported))).map(String).join("\n");
  assert.ok(files.includes("mock-chat"));
  for (const secret of [KEY, open.url]) assert.equal(files.includes(secret) || saved.includes(secret), false, secret);
  assert.equal(await page.evaluate((secret) => location.href.includes(secret) || document.body.innerText.includes(secret), KEY), false);
});
