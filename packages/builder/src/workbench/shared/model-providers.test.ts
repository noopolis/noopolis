import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { agentRunModel, configuredModels, readProviders, runModel, splitRef, updateProvider, type ProvidersState } from "./model-providers.ts";

const state: ProvidersState = {
  memorySearch: "",
  providers: [
    { id: "openai", type: "hosted", label: "OpenAI", key: "sk-1", models: [{ id: "gpt-4.1-mini", kind: "chat" }, { id: "text-embedding-3-small", kind: "embedding" }] },
    { id: "anthropic", type: "hosted", label: "Anthropic", models: [{ id: "claude-haiku-4-5", kind: "chat" }] },
    { id: "ollama", type: "endpoint", label: "Ollama", baseUrl: "http://localhost:11434/v1", models: [{ id: "llama3.2:1b", kind: "chat" }] },
    { id: "transformers-js", type: "browser", label: "Transformers.js", models: [{ id: "onnx-community/Qwen2.5-0.5B-Instruct", kind: "chat", dtype: "q4f16" }] },
  ],
};

describe("model providers", () => {
  it("splits refs at the first slash so model ids keep theirs", () => {
    expect(splitRef("transformers-js/onnx-community/Qwen2.5-0.5B-Instruct")).toEqual({ provider: "transformers-js", model: "onnx-community/Qwen2.5-0.5B-Instruct" });
  });

  it("resolves only configured chat models, with what each source needs", () => {
    expect(runModel("openai/gpt-4.1-mini", state)).toEqual({ source: "hosted", ref: "openai/gpt-4.1-mini", provider: "openai", model: "gpt-4.1-mini", key: "sk-1" });
    expect(runModel("openai/text-embedding-3-small", state)).toBeNull();
    expect(runModel("anthropic/claude-haiku-4-5", state)).toBeNull();
    expect(runModel("ollama/llama3.2:1b", state)).toMatchObject({ source: "endpoint", baseUrl: "http://localhost:11434/v1", key: "" });
    expect(runModel("transformers-js/onnx-community/Qwen2.5-0.5B-Instruct", state)).toMatchObject({ source: "browser", engine: "transformers", dtype: "q4f16" });
    expect(agentRunModel("openai/gpt-5", "ollama/llama3.2:1b", state)?.ref).toBe("ollama/llama3.2:1b");
    expect(agentRunModel(undefined, "", state)?.ref).toBe("openai/gpt-4.1-mini");
  });

  describe("in this browser", () => {
    const stored = new Map<string, string>();
    beforeEach(() => {
      Object.assign(globalThis, {
        localStorage: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v) },
        window: { dispatchEvent: () => true },
      });
    });
    afterEach(() => { stored.clear(); });

    it("keeps embedding models out of chat lists and drops a provider left empty", () => {
      updateProvider({ id: "openai", type: "hosted", label: "OpenAI", key: "sk-1" }, (entry) => ({ ...entry, models: [{ id: "text-embedding-3-small", kind: "embedding" }] }));
      expect(configuredModels("chat")).toEqual([]);
      expect(configuredModels("embedding").map((model) => model.ref)).toEqual(["openai/text-embedding-3-small"]);
      updateProvider({ id: "openai", type: "hosted", label: "OpenAI" }, (entry) => ({ ...entry, key: undefined, models: [] }));
      expect(readProviders().providers).toEqual([]);
      stored.set("noopolis-providers", "{not json");
      expect(readProviders()).toEqual({ providers: [], memorySearch: "" });
    });
  });
});
