// The city tour's storyteller calls the first chat model set up in Settings > Providers once per chapter, with its token
// cap, and answers null rather than failing, so the tour keeps its authored story.
import assert from "node:assert/strict";
import { test } from "vitest";
import type { ProviderEntry, ProvidersState } from "./model-providers.ts";
import { tellTour, type TourAsk } from "./tour-storyteller.ts";

const ask: TourAsk = { system: "Be a guide.", turns: ["Example facts", "Example story", "Facts"], maxTokens: 140 };
const state = (...providers: ProviderEntry[]): ProvidersState => ({ providers, memorySearch: "" });
const endpoint: ProviderEntry = { id: "ollama", type: "endpoint", label: "Ollama", baseUrl: "http://box:11434/v1/", models: [{ id: "qwen3:4b", kind: "chat" }] };
type Sent = { url: string; headers: Record<string, string>; body: Record<string, unknown> };

function recorder(reply: unknown, ok = true): { send: typeof fetch; sent: Sent[] } {
  const sent: Sent[] = [];
  const send = (async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    return { ok, json: async () => reply } as Response;
  }) as typeof fetch;
  return { send, sent };
}
const signal = new AbortController().signal;

test("an endpoint gets one chat completion with the guide's turns and the token cap", async () => {
  const { send, sent } = recorder({ choices: [{ message: { content: "Meanwhile, tram 5 rolls in." } }] });
  assert.equal(await tellTour(ask, signal, state(endpoint), send), "Meanwhile, tram 5 rolls in.");
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.url, "http://box:11434/v1/chat/completions");
  assert.equal(sent[0]?.body["max_tokens"], 140);
  assert.deepEqual((sent[0]?.body["messages"] as { role: string }[]).map(m => m.role), ["system", "user", "assistant", "user"]);
});

test("hosted providers: OpenAI-compatible ones by their chat base, Anthropic by its messages API", async () => {
  const openai = recorder({ choices: [{ message: { content: "Hi." } }] });
  await tellTour(ask, signal, state({ id: "openai", type: "hosted", label: "OpenAI", key: "sk-1", models: [{ id: "gpt-x", kind: "chat" }] }), openai.send);
  assert.equal(openai.sent[0]?.url, "https://api.openai.com/v1/chat/completions");
  assert.equal(openai.sent[0]?.body["max_completion_tokens"], 140);
  assert.equal(openai.sent[0]?.headers["authorization"], "Bearer sk-1");
  const anthropic = recorder({ content: [{ text: "Hello." }] });
  const told = await tellTour(ask, signal, state({ id: "anthropic", type: "hosted", label: "Anthropic", key: "k", models: [{ id: "m", kind: "chat" }] }), anthropic.send);
  assert.equal(told, "Hello.");
  assert.equal(anthropic.sent[0]?.url, "https://api.anthropic.com/v1/messages");
  assert.equal(anthropic.sent[0]?.body["system"], "Be a guide.");
  assert.equal(anthropic.sent[0]?.body["max_tokens"], 140);
});

test("a browser model tells it in the models worker", async () => {
  const browser: ProviderEntry = { id: "transformers-js", type: "browser", label: "Transformers.js", models: [{ id: "tiny", kind: "chat" }] };
  const asked: unknown[] = [];
  const told = await tellTour(ask, signal, state(browser), fetch, async (model, messages, maxTokens) => { asked.push(model, messages.length, maxTokens); return "Here we are."; });
  assert.equal(told, "Here we are.");
  assert.deepEqual(asked.slice(1), [4, 140]);
});

test("no model, a refusal, an empty reply or a dead network answer null and send nothing more", async () => {
  const none = recorder({});
  assert.equal(await tellTour(ask, signal, state(), none.send), null);
  assert.equal(none.sent.length, 0, "with no model set up nothing is sent");
  assert.equal(await tellTour(ask, signal, state(endpoint), recorder({}, false).send), null);
  assert.equal(await tellTour(ask, signal, state(endpoint), recorder({ choices: [{ message: { content: " " } }] }).send), null);
  const dead = (async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch;
  assert.equal(await tellTour(ask, signal, state(endpoint), dead), null);
});
