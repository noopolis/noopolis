// Real browser models for the GPU tests: which engines to run, and installing one through Settings > Providers.
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import type { Page } from "playwright-core";

export const SHOTS = process.env.NOOPOLIS_SHOTS ?? tmpdir();
const wanted = process.env.NOOPOLIS_BROWSER_MODEL ?? "";
/** NOOPOLIS_BROWSER_MODEL=1 runs the real model tests on both engines; an engine name runs that one. */
export const wantsEngine = (engine: string): boolean => wanted === "1" || wanted === engine;
export const ENGINES = [
  { engine: "transformers", provider: "transformers-js", model: process.env.NOOPOLIS_TRANSFORMERS_MODEL ?? "onnx-community/Qwen2.5-0.5B-Instruct" },
  { engine: "webllm", provider: "webllm", model: process.env.NOOPOLIS_WEBLLM_MODEL ?? "Qwen2.5-0.5B-Instruct-q4f16_1-MLC" },
] as const;

/** Installs the model from Settings > Providers and waits until the browser cache holds it. The dialog stays open. */
export async function installFromProviders(page: Page, source: (typeof ENGINES)[number]): Promise<void> {
  await page.getByRole("button", { name: "Settings" }).first().click();
  await page.getByRole("tab", { name: "Providers" }).click();
  if (source.engine === "transformers") {
    await page.getByRole("searchbox", { name: "Search the Hugging Face Hub" }).fill(source.model.split("/")[1] ?? source.model);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.getByRole("button", { name: "Choose " + source.model, exact: true }).click();
    const row = page.locator("[data-hub-model='" + source.model + "']");
    assert.equal(await row.getByRole("combobox", { name: "Quantization of " + source.model }).inputValue(), "q4");
    await row.getByRole("button", { name: "Install" }).click();
    await row.locator("[data-install-progress]").waitFor({ timeout: 60000 });
  } else {
    await page.getByRole("combobox", { name: "Catalog" }).selectOption("webllm");
    await page.getByRole("searchbox", { name: "Search the WebLLM catalog" }).fill(source.model);
    await page.getByRole("button", { name: "Install " + source.model, exact: true }).click();
  }
  const installed = page.locator("[data-installed-model='" + source.model + "']:not([data-cached='checking'])");
  await installed.waitFor({ timeout: 1_200_000 });
  assert.equal(await installed.getAttribute("data-cached"), "true");
}
