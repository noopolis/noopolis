// The sidebar's agent settings export the same project the removed edit dialog did, and every setting in
// docs/agent-config-map.md changes the compiled output where the map says.
import assert from "node:assert/strict";
import { clearAgentModel, demo, setAgentMind, setAgentModel, type MemoryBinding, type Person, type Runtime, type Society } from "@noopolis/model";
import { test } from "vitest";
import { parse } from "yaml";
import { projectFiles } from "../../simulation/export/index.ts";
import { agentSettings, applyAgentSettings, memorySettings, runtimeName, type AgentSettings } from "./agent-settings.ts";

// The demo with every person an LLM agent: only LLM agents export their runtime, model, memory and documents.
const llmDemo = (): Society => {
  const s = demo();
  for (const person of s.people) setAgentMind(person, { body: "llm" });
  return s;
};

// The dialog's runtime and memory reader as it shipped before the sidebar took over, kept as the reference.
function dialogSettings(form: FormData, p: Pick<Person, "runtime" | "memory">): { runtime: Runtime; memory: MemoryBinding[] } {
  const name = String(form.get("runtime") ?? "");
  let runtime: Runtime = runtimeName(p) === name && p.runtime ? p.runtime : name;
  if (name === "scripted-voice") {
    const lines = String(form.get("lines") ?? "").split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
    runtime = { name, options: { ...(typeof runtime === "object" ? runtime.options : {}), lines } };
  }
  if (!form.has("memory")) return { runtime, memory: [] };
  const original: MemoryBinding[] = p.memory?.length ? p.memory : [{ id: "self", store: { kind: "sqlite" } }];
  const prior = memorySettings(p);
  const dreams = form.has("dreams");
  const interval = String(form.get("interval") || prior.interval).trim();
  if (prior.dreams === dreams && (!dreams || interval === prior.interval)) return { runtime, memory: original };
  const scheduled = (bank: MemoryBinding): boolean => (bank["consolidation"] as { mode?: unknown } | undefined)?.mode === "scheduled";
  const memory = original.map((bank, i) => {
    if (dreams && (scheduled(bank) || (!prior.dreams && !i))) return { ...bank, consolidation: { mode: "scheduled", schedule: interval } };
    if (!dreams && scheduled(bank)) return { ...bank, consolidation: { mode: "disabled" } };
    return bank;
  });
  return { runtime, memory };
}

const form = (settings: AgentSettings): FormData => {
  const f = new FormData();
  f.set("runtime", settings.runtime);
  if (settings.lines) f.set("lines", settings.lines.join("\n"));
  if (settings.memory) f.set("memory", "on");
  if (settings.dreams) f.set("dreams", "on");
  if (settings.interval) f.set("interval", settings.interval);
  return f;
};

const agent = (s: Society): Person => {
  const p = s.people[0];
  if (!p) throw Error("The demo has no agents.");
  return p;
};

test("the sidebar's runtime and memory writes export the same project as the edit dialog", () => {
  const starts: Pick<Person, "runtime" | "memory">[] = [
    {},
    { runtime: "daimon", memory: [{ id: "self", store: { kind: "sqlite" } }] },
    { runtime: { name: "daimon", options: { engine: "grok" } }, memory: [{ id: "owner", store: { kind: "json" }, consolidation: { mode: "scheduled", schedule: "6h" } }] },
    { runtime: { name: "scripted-voice", options: { lines: ["One.", "Two."] } } },
  ];
  const choices: AgentSettings[] = [
    { runtime: "openclaw", memory: false, dreams: false },
    { runtime: "picoclaw", memory: true, dreams: false },
    { runtime: "daimon", memory: true, dreams: true, interval: "12h" },
    { runtime: "daimon", memory: true, dreams: true, interval: "6h" },
    { runtime: "scripted-voice", lines: ["Hear me.", "Again."], memory: true, dreams: false },
    { runtime: "opencode", memory: false, dreams: false },
  ];
  for (const start of starts)
    for (const choice of choices) {
      const dialog = llmDemo(), sidebar = llmDemo();
      Object.assign(agent(dialog), structuredClone(start));
      Object.assign(agent(sidebar), structuredClone(start));
      Object.assign(agent(dialog), dialogSettings(form(choice), agent(dialog)));
      Object.assign(agent(sidebar), applyAgentSettings(agent(sidebar), { ...agentSettings(agent(sidebar)), engine: undefined, ...choice }));
      assert.deepEqual(projectFiles(sidebar), projectFiles(dialog), JSON.stringify([start, choice]));
    }
});

test("a new agent from the sidebar exports as the dialog's default new agent did", () => {
  const sidebar = llmDemo(), dialog = llmDemo();
  const base = { mind: { body: "llm" as const }, id: "new-agent", name: "New agent", role: "", portrait: -1, traits: [], story: "", goal: "", instructions: "", tools: [], teamIds: [agent(demo()).teamIds[0] ?? ""] };
  sidebar.people.push({ ...base, runtime: "openclaw", memory: [] });
  dialog.people.push({ ...base, ...dialogSettings(form({ runtime: "openclaw", memory: false, dreams: false }), {}) });
  assert.deepEqual(projectFiles(sidebar), projectFiles(dialog));
});

test("each sidebar setting changes the compiled agent where the config map says", () => {
  const s = llmDemo(), p = agent(s);
  const spawnfile = (): Record<string, unknown> => parse(String(projectFiles(s)["agents/" + p.id + "/Spawnfile"])) as Record<string, unknown>;
  const doc = (): string => String(projectFiles(s)["agents/" + p.id + "/AGENTS.md"]);

  Object.assign(p, { name: "Ada Quill", role: "Archivist", traits: ["Patient", "Exact"], goal: "Index the stacks.", story: "Grew up in the reading room.", instructions: "Answer in one line." });
  for (const line of ["# Ada Quill", "## Role\n\nArchivist", "## Personality\n\nPatient, Exact", "## Goal\n\nIndex the stacks.", "## Story\n\nGrew up in the reading room.", "## Instructions\n\nAnswer in one line."])
    assert.ok(doc().includes(line), line);

  Object.assign(p, applyAgentSettings(p, { ...agentSettings(p), runtime: "daimon", engine: "grok", memory: true, dreams: true, interval: "8h" }));
  assert.deepEqual(spawnfile()["runtime"], { name: "daimon", options: { engine: "grok" } });
  assert.deepEqual(spawnfile()["memory"], [{ id: "self", store: { kind: "sqlite" }, consolidation: { mode: "scheduled", schedule: "8h" } }]);
  Object.assign(p, applyAgentSettings(p, { ...agentSettings(p), engine: "codex" }));
  assert.equal(spawnfile()["runtime"], "daimon");
  assert.throws(() => applyAgentSettings(p, { ...agentSettings(p), interval: "forever" }), /interval/);

  setAgentModel(p, { provider: "anthropic", name: "claude-sonnet-4-5" });
  assert.deepEqual(spawnfile()["execution"], { model: { primary: { provider: "anthropic", name: "claude-sonnet-4-5" } } });
  clearAgentModel(p);
  assert.equal(spawnfile()["execution"], undefined);

  p.soul = "Dry, warm.\n";
  p.seed = "The fire of 1904.\n";
  const files = projectFiles(s);
  assert.equal(files["agents/" + p.id + "/SOUL.md"], p.soul);
  assert.equal(files["agents/" + p.id + "/MEMORY.md"], p.seed);
  assert.deepEqual((spawnfile()["workspace"] as { docs: unknown }).docs, { system: "AGENTS.md", soul: "SOUL.md", memory: "MEMORY.md" });

  const other = s.people[1];
  if (!other) throw Error("The demo needs two agents.");
  s.relations = [{ id: "tie-test", from: p.id, to: other.id, type: "Mentors", note: "Weekly walks.", strength: 4 }];
  assert.ok(doc().includes("-> `" + other.id + "` (" + other.name + "): Mentors (strength 4 of 5). Weekly walks. [relation `tie-test`]"), doc());
  s.relations = [];
  assert.ok(!doc().includes("tie-test"));
});
