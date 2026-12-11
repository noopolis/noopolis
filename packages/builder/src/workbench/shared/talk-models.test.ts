import assert from "node:assert/strict";
import { test } from "vitest";
import { emptySociety, jungianParts, setAgentMind, setInnerParts, type Person, type Society } from "@noopolis/model";
import type { ProvidersState } from "./model-providers.ts";
import { isTiny, modelWeights, preferChatModel, quietTalkers, talkOn, tinyTalk } from "./talk-models.ts";

const person = (id: string): Person => ({ id, name: id, role: "", portrait: -1, traits: [], story: "", goal: "", instructions: "", tools: [], teamIds: [] });
/** Mara and Julián with inner minds, a narrator voice, and someone on rules who never talks. */
function couple(): Society {
  const s: Society = { ...emptySociety("S"), people: [person("Mara"), person("Julián"), person("Nico"), person("Ana")] };
  setInnerParts(s.people[0]!, jungianParts("animus"));
  setInnerParts(s.people[1]!, jungianParts("anima"));
  setAgentMind(s.people[2]!, { voice: true });
  setAgentMind(s.people[3]!, { rules: "stochastic" });
  return s;
}
const browser = { id: "transformers-js", type: "browser" as const, label: "Transformers.js", models: [{ id: "HuggingFaceTB/SmolLM2-135M-Instruct", kind: "chat" as const }] };
const ollama = { id: "ollama", type: "endpoint" as const, label: "Ollama", baseUrl: "http://127.0.0.1:11434/v1", models: [{ id: "qwen3:4b-instruct-2507-q4_K_M", kind: "chat" as const }] };

test("reads a model's size from its name", () => {
  assert.equal(modelWeights("HuggingFaceTB/SmolLM2-135M-Instruct"), 135e6);
  assert.equal(modelWeights("onnx-community/Qwen2.5-0.5B-Instruct"), 0.5e9);
  assert.equal(modelWeights("qwen3:4b-instruct-2507-q4_K_M"), 4e9);
  assert.equal(modelWeights("gpt-4o-mini"), undefined);
  assert.ok(isTiny("SmolLM2-360M") && !isTiny("Llama-3.2-1B") && !isTiny("gpt-4o-mini"));
});

test("asks about the people who would talk on a tiny model, offering the endpoint", () => {
  const state: ProvidersState = { memorySearch: "", providers: [browser, ollama] };
  const talk = tinyTalk(couple(), state);
  assert.deepEqual(talk?.people.map((p) => p.id), ["Mara", "Julián", "Nico"]);
  assert.equal(talk?.tiny, "HuggingFaceTB/SmolLM2-135M-Instruct");
  assert.deepEqual(talk?.bigger.map((model) => model.ref), ["ollama/qwen3:4b-instruct-2507-q4_K_M"]);
  assert.equal(tinyTalk(couple(), { memorySearch: "", providers: [ollama, browser] }), null, "the endpoint comes first: nobody talks on the tiny one");
  assert.equal(tinyTalk(couple(), { memorySearch: "", providers: [] }), null, "no model: nobody talks");
});

test("a pick moves everyone off the tiny model: the inner minds' model and the first chat model for voices", () => {
  const s = couple(), state: ProvidersState = { memorySearch: "", providers: [browser, ollama] };
  const talk = tinyTalk(s, state);
  const ref = "ollama/qwen3:4b-instruct-2507-q4_K_M";
  talkOn(s, talk?.people ?? [], ref);
  const next = preferChatModel(state, ref);
  assert.deepEqual(next.providers.map((p) => p.id), ["ollama", "transformers-js"]);
  assert.equal(s.people[0]?.mind?.model, ref);
  assert.equal(tinyTalk(s, next), null);
});

test("names the people who stay quiet for want of a chat model, and nobody once one is set up", () => {
  assert.deepEqual(quietTalkers(couple(), { memorySearch: "", providers: [] }).map((p) => p.id), ["Mara", "Julián", "Nico"]);
  assert.deepEqual(quietTalkers(couple(), { memorySearch: "", providers: [ollama] }), []);
});
