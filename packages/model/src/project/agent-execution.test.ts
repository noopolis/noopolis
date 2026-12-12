import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { demo } from "./model.ts";
import { compileProject } from "../export/project-export.ts";
import { agentRuntimeId, readAgentModel, setAgentModel, setAgentRuntime } from "./agent-execution.ts";
import { setAgentMind } from "./agent-body.ts";

test("setAgentModel writes Spawnfile execution.model.primary and preserves sibling fields", () => {
  const society = demo();
  const person = society.people[0];
  assert.ok(person);
  setAgentMind(person, { body: "llm" });
  person.execution = {
    sandbox: { mode: "sandboxed" },
    model: { fallback: [{ provider: "openai", name: "gpt-4o-mini" }] },
  };

  setAgentRuntime(person, "daimon");
  setAgentModel(person, {
    provider: "anthropic",
    name: "claude-sonnet-4-5",
    auth: { method: "claude-code" },
  });

  assert.equal(agentRuntimeId(person), "daimon");
  assert.deepEqual(readAgentModel(person), {
    provider: "anthropic",
    name: "claude-sonnet-4-5",
    auth: { method: "claude-code" },
  });

  const files = compileProject(society, () => ({}));
  const raw = files["agents/" + person.id + "/Spawnfile"];
  assert.equal(typeof raw, "string");
  const manifest = parse(String(raw)) as {
    runtime?: unknown;
    execution?: {
      sandbox?: { mode?: string };
      model?: {
        primary?: { provider?: string; name?: string; auth?: { method?: string } };
        fallback?: { provider?: string; name?: string }[];
      };
    };
  };
  assert.equal(manifest.runtime, "daimon");
  assert.equal(manifest.execution?.sandbox?.mode, "sandboxed");
  assert.deepEqual(manifest.execution?.model?.primary, {
    provider: "anthropic",
    name: "claude-sonnet-4-5",
    auth: { method: "claude-code" },
  });
  assert.deepEqual(manifest.execution?.model?.fallback, [{ provider: "openai", name: "gpt-4o-mini" }]);
});

test("setAgentModel handles local Ollama endpoints cleanly", () => {
  const society = demo();
  const person = society.people[0];
  assert.ok(person);

  setAgentModel(person, {
    provider: "local",
    name: "qwen3:32b",
    auth: { method: "none" },
    endpoint: { compatibility: "openai", base_url: "http://host.docker.internal:11434/v1" },
  });

  assert.deepEqual(readAgentModel(person), {
    provider: "local",
    name: "qwen3:32b",
    auth: { method: "none" },
    endpoint: { compatibility: "openai", base_url: "http://host.docker.internal:11434/v1" },
  });
});

test("setAgentModel refuses a Spawnfile endpoint provider without its endpoint", () => {
  const person = structuredClone(demo().people[0]!);
  assert.throws(() => setAgentModel(person, { provider: "local", name: "qwen3:4b" }), /local models must declare endpoint/);
  assert.throws(() => setAgentModel(person, { provider: "custom", name: "qwen3:4b" }), /custom models must declare endpoint/);
  setAgentModel(person, { provider: "local", name: "qwen3:4b", endpoint: { compatibility: "openai", base_url: "http://localhost:11434/v1" } });
  assert.equal(readAgentModel(person)?.provider, "local");
});
