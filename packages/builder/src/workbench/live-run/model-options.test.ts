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

test("resolveAuthBadge depends on runtime and reports honest host CLI status", () => {
  const claudeTarget = { provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" as const } };
  const codexTarget = { provider: "openai", name: "gpt-5.4", auth: { method: "codex" as const } };
  const localTarget = { provider: "local", name: "qwen3:32b", auth: { method: "none" as const } };

  // Runtimes that use no LLM auth get no badge at all.
  assert.equal(resolveAuthBadge(claudeTarget, probes, "scripted-voice"), null);
  assert.equal(resolveAuthBadge(null, probes, "scripted-voice"), null);

  // Runtimes without a claude-code or codex adapter say "Not supported".
  assert.equal(resolveAuthBadge(claudeTarget, probes, "openfang")?.label, "Not supported");
  assert.equal(resolveAuthBadge(codexTarget, probes, "openfang")?.label, "Not supported");
  assert.equal(resolveAuthBadge(claudeTarget, probes, "daimon")?.label, "Not supported");
  assert.equal(resolveAuthBadge(claudeTarget, probes, "hermes-agent")?.label, "Not supported");
  assert.equal(resolveAuthBadge(claudeTarget, probes, "opencode")?.label, "Not supported");

  // Supported runtimes report only what is really known (host CLI login), without claiming Spawnfile sync.
  const openclawClaude = resolveAuthBadge(claudeTarget, probes, "openclaw");
  assert.equal(openclawClaude?.label, "Host CLI signed in");
  assert.doesNotMatch(openclawClaude?.label ?? "", /^Signed in$/);
  assert.equal(resolveAuthBadge(codexTarget, probes, "openclaw")?.label, "Host CLI signed out");
  assert.equal(resolveAuthBadge(codexTarget, probes, "daimon")?.label, "Host CLI signed out");
  assert.equal(resolveAuthBadge(localTarget, probes, "openclaw")?.label, "Ollama ready");

  const missingClis: LiveRunAuthProbe[] = [
    { id: "claude-code", label: "Claude Code", installed: false, loggedIn: false, detail: "CLI not found" },
    { id: "codex", label: "Codex", installed: false, loggedIn: false, detail: "CLI not found" },
    { id: "ollama", label: "Ollama", installed: false, loggedIn: false, running: false, models: [], detail: "Not installed" },
  ];
  assert.equal(resolveAuthBadge(claudeTarget, missingClis, "openclaw")?.label, "Claude CLI missing");
  assert.equal(resolveAuthBadge(localTarget, missingClis, "openclaw")?.label, "Ollama not found");
});
