import { demo, setAgentMind, validateSociety, attachAsset, effectiveConnections, type Person, type Society, type Workspace } from "@noopolis/model";
import { mergeWorkspace } from "@noopolis/model";
import { documentPage, pageUrl, projectForUrl } from "./routes.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { memorySettings, readAgentSettings } from "./agent-settings.ts";
import { projectFiles } from "../../simulation/export/index.ts";

// The demo with every person an LLM agent: only LLM agents export their runtime, model, memory and documents.
const llmDemo = (): Society => {
  const s = demo();
  for (const person of s.people) setAgentMind(person, { body: "llm" });
  return s;
};

function must<T>(value: T | null | undefined, label = "a value"): T {
  if (value === null || value === undefined) throw Error("Expected " + label + ".");
  return value;
}
const input = (values: Record<string, string>): FormData => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
const first = <T>(list: T[]): T => must(list[0], "a first entry");

test("runtime, private memory and dream settings preserve imported banks and explicit off choices", () => {
  const p: Pick<Person, "runtime" | "memory"> = {
    runtime: { name: "daimon", options: { engine: "codex" } },
    memory: [
      { id: "owner", store: { kind: "json", path: "/data/owner/log.jsonl" }, retention: { forgetting: "manual" } },
    ],
  };
  const active = readAgentSettings(input({ runtime: "daimon", memory: "on", dreams: "on", interval: "2h" }), p);
  assert.deepEqual(active.runtime, p.runtime);
  assert.equal(first(active.memory).store["path"], first(must(p.memory)).store["path"]);
  assert.deepEqual(memorySettings(active), { enabled: true, dreams: true, interval: "2h" });
  assert.deepEqual(
    first(readAgentSettings(input({ runtime: "picoclaw", memory: "on" }), active).memory)["consolidation"],
    { mode: "disabled" },
  );
  assert.deepEqual(readAgentSettings(input({ runtime: "opencode" }), active), { runtime: "opencode", memory: [] });
  assert.equal(memorySettings({}).enabled, false);
});

test("an imported project's scoped toolsets follow team membership and tool switches survive a design round trip", () => {
  const s = llmDemo();
  const kit = { id: "research-bundle", name: "Research desk", kind: "bundle", connections: [
    { name: "society-web", transport: "streamable_http", url: "http://society-web:8080/mcp", tools: ["search", "read"] },
    { name: "archive", transport: "streamable_http", url: "http://archive:8080/mcp", tools: ["find_record", "read_record"] },
  ] };
  attachAsset(s, first(s.teams), kit);
  const p = first(s.people);
  p.disabledTools = { "society-web": ["read"] };
  const saved = validateSociety(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(must(effectiveConnections(saved, first(saved.people)).find((c) => c.name === "society-web")).tools, [
    "search",
  ]);
  assert.equal(effectiveConnections(saved, must(saved.people.at(-1))).length, 0);
  const altered = { ...kit, id: "different", connections: [{ ...first(kit.connections), url: "https://other.test/mcp" }] };
  assert.throws(() => attachAsset(s, p, altered), /distinct server name/);
  assert.deepEqual(
    effectiveConnections(s, p).map((v) => v.name),
    ["society-web", "archive"],
  );
  p.disabledTools = { "society-web": ["search", "read"], archive: ["find_record", "read_record"] };
  const files = projectFiles(s);
  assert.equal(parse(String(files["agents/" + p.id + "/Spawnfile"])).environment, undefined);
});

test("project export keeps exact Markdown and native runtime wiring", () => {
  const s = llmDemo();
  s.prompt = "# Society\n\nOne voice.\n";
  first(s.teams).prompt = "# First group\n\n";
  const p = first(s.people);
  Object.assign(p, {
    runtime: "daimon",
    prompt: "# Directives\n\n  Literal spaces  \n",
    soul: "A calm voice.\n",
    seed: "Yesterday.\n",
    memory: [{ id: "self", store: { kind: "sqlite" }, consolidation: { mode: "scheduled", schedule: "12h" } }],
  });
  const files = projectFiles(s),
    agent = parse(String(files["agents/maya/Spawnfile"]));
  assert.equal(files["agents/maya/AGENTS.md"], p.prompt);
  assert.equal(files["agents/maya/SOUL.md"], p.soul);
  assert.equal(files["TEAM.md"], s.prompt);
  assert.equal(files["teams/engineering/TEAM.md"], first(s.teams).prompt);
  assert.deepEqual(agent.workspace.docs, { system: "AGENTS.md", soul: "SOUL.md", memory: "MEMORY.md" });
  assert.deepEqual(agent.memory, p.memory);
  assert.equal(agent.runtime, "daimon");
  assert.equal(parse(String(files["Simfile"])).spawnfile, "./Spawnfile");
  assert.equal(parse(String(files["Moltnet"])).server.listen_addr, "127.0.0.1:8787");
});

test("real page links preserve a static base folder and offline documents share one storage origin", () => {
  assert.equal(
    pageUrl("library", "https://example.test/build/canvas.html?q=1"),
    "https://example.test/build/library",
  );
  for (const old of ["library", "marketplace"]) {
    assert.equal(documentPage(new URL("file:///tmp/index.html?page=" + old)), "library");
    assert.equal(documentPage(new URL("https://example.test/" + old + ".html")), "library");
  }
  assert.equal(pageUrl("people", "file:///tmp/editor/index.html"), "file:///tmp/editor/index.html?page=agents");
  for (const name of ["people", "agents"])
    assert.equal(documentPage(new URL("file:///tmp/editor/index.html?page=" + name)), "agents");
});

test("an editor URL names its project, including unambiguous older place links", () => {
  const projects = [
    { id: "one", teams: [{ id: "desk" }, { id: "newsroom" }] },
    { id: "two", teams: [{ id: "desk" }] },
  ];
  const find = (link: string) => projectForUrl(projects, new URL(link, "https://example.test/"));
  for (const url of ["/canvas", "/agents", "/marketplace", "/?project=one", "/canvas?place=desk", "/canvas?project=gone&place=newsroom"])
    assert.equal(find(url), undefined);
  assert.equal(find("/canvas?place=newsroom"), projects[0]);
  assert.equal(find("/agents?project=two"), projects[1]);
  const canvas = pageUrl("map", "https://example.test/build/", "one");
  assert.equal(pageUrl("agents", canvas), "https://example.test/build/agents?project=one");
  assert.equal(pageUrl("home", canvas), "https://example.test/build/");
});

test("saving a profile from another tab preserves unrelated changes and removals", () => {
  const before: Workspace = { version: 1, societies: [demo()], active: "common-ground", favourites: [], toolBundles: [], libraries: [], savedAgents: [] },
    a = structuredClone(before),
    b = structuredClone(before);
  first(first(a.societies).people).role = "Editor";
  must(first(b.societies).people[1]).role = "Designer";
  first(b.societies).people.pop();
  const merged = mergeWorkspace(before, a, b);
  assert.equal(first(first(merged.societies).people).role, "Editor");
  assert.equal(must(first(merged.societies).people[1]).role, "Designer");
  assert.equal(first(merged.societies).people.length, 6);
});
