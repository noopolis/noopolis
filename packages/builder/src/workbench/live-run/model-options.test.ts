import assert from "node:assert/strict";
import { test } from "vitest";
import type { LiveRunAuthProbe } from "../../simulation/export/index.ts";
import { buildModelOptions, modelOptionKey, resolveAuthBadge } from "./model-options.ts";

const probes: LiveRunAuthProbe[] = [
  { id: "claude-code", label: "Claude Code", installed: true, loggedIn: true, detail: "Signed in" },
  { id: "codex", label: "Codex", installed: true, loggedIn: false, detail: "Not signed in" },
  { id: "ollama", label: "Ollama", installed: true, loggedIn: true, running: true, models: ["deepseek-r1:14b"], detail: "Ollama ready (1)" },
];

test("buildModelOptions appends detected local Ollama models and preserves custom model targets", () => {
  const custom = { provider: "anthropic", name: "claude-custom-test", auth: { method: "api_key" as const } };
  const options = buildModelOptions(custom, probes);
  assert.ok(options.some((o) => o.target.name === "deepseek-r1:14b" && o.target.provider === "local"));
  assert.ok(options.some((o) => o.key === modelOptionKey(custom)));
});

test("resolveAuthBadge reports real detected CLI login states without inventing Signed in", () => {
  assert.equal(
    resolveAuthBadge({ provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" } }, probes).label,
    "Signed in",
  );
  assert.equal(
    resolveAuthBadge({ provider: "openai", name: "gpt-5.4", auth: { method: "codex" } }, probes).label,
    "Not signed in",
  );
  assert.equal(
    resolveAuthBadge({ provider: "local", name: "qwen3:32b", auth: { method: "none" } }, probes).label,
    "Ollama ready",
  );
  const missingClis: LiveRunAuthProbe[] = [
    { id: "claude-code", label: "Claude Code", installed: false, loggedIn: false, detail: "CLI not found" },
    { id: "codex", label: "Codex", installed: false, loggedIn: false, detail: "CLI not found" },
    { id: "ollama", label: "Ollama", installed: false, loggedIn: false, running: false, models: [], detail: "Not installed" },
  ];
  assert.equal(
    resolveAuthBadge({ provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" } }, missingClis).label,
    "Claude CLI missing",
  );
  assert.equal(
    resolveAuthBadge({ provider: "local", name: "qwen3:32b", auth: { method: "none" } }, missingClis).label,
    "Ollama not found",
  );
});
