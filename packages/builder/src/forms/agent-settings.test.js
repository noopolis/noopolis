import { demo, validateSociety, attachAsset, effectiveConnections } from "@noopolis/model";
import { mergeWorkspace } from "@noopolis/model";
import { documentPage, pageUrl, projectForUrl } from "../workbench/shared/index.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { memorySettings, readAgentSettings } from "./agent-settings.js";
import { catalog, assetConnections } from "../library/index.js";
import { projectFiles } from "../simulation/export/index.ts";
const input = (values) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};

test("runtime, private memory and dream settings preserve imported banks and explicit off choices", () => {
  const p = {
    runtime: { name: "daimon", options: { engine: "codex" } },
    memory: [
      { id: "owner", store: { kind: "json", path: "/data/owner/log.jsonl" }, retention: { forgetting: "manual" } },
    ],
  };
  const active = readAgentSettings(input({ runtime: "daimon", memory: "on", dreams: "on", interval: "2h" }), p);
  assert.deepEqual(active.runtime, p.runtime);
  assert.equal(active.memory[0].store.path, p.memory[0].store.path);
  assert.deepEqual(memorySettings(active), { enabled: true, dreams: true, interval: "2h" });
  assert.equal(
    readAgentSettings(input({ runtime: "picoclaw", memory: "on" }), active).memory[0].consolidation.mode,
    "disabled",
  );
  assert.deepEqual(readAgentSettings(input({ runtime: "opencode" }), active), { runtime: "opencode", memory: [] });
  assert.equal(memorySettings({}).enabled, false);
});

test("scoped bundles follow team membership and tool switches survive a design round trip", () => {
  const s = demo(),
    a = catalog({}).find((a) => a.id === "research-bundle");
  const kit = { ...a, connections: assetConnections({}, a) };
  attachAsset(s, s.teams[0], kit);
  const p = s.people[0];
  p.disabledTools = { "society-web": ["read"] };
  const saved = validateSociety(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(effectiveConnections(saved, saved.people[0]).find((c) => c.name === "society-web").tools, [
    "search",
  ]);
  assert.equal(effectiveConnections(saved, saved.people.at(-1)).length, 0);
  const altered = { ...kit, id: "different", connections: [{ ...kit.connections[0], url: "https://other.test/mcp" }] };
  assert.throws(() => attachAsset(s, p, altered), /distinct server name/);
  assert.deepEqual(
    effectiveConnections(s, p).map((v) => v.name),
    ["society-web", "archive"],
  );
  p.disabledTools = { "society-web": ["search", "read"], archive: ["find_record", "read_record"] };
  const files = projectFiles(s);
  assert.equal(parse(files["agents/" + p.id + "/Spawnfile"]).environment, undefined);
});

test("project export keeps exact Markdown and native runtime wiring", () => {
  const s = demo();
  s.prompt = "# Society\n\nOne voice.\n";
  s.teams[0].prompt = "# First group\n\n";
  const p = s.people[0];
  Object.assign(p, {
    runtime: "daimon",
    prompt: "# Directives\n\n  Literal spaces  \n",
    soul: "A calm voice.\n",
    seed: "Yesterday.\n",
    memory: [{ id: "self", store: { kind: "sqlite" }, consolidation: { mode: "scheduled", schedule: "12h" } }],
  });
  const files = projectFiles(s),
    agent = parse(files["agents/maya/Spawnfile"]);
  assert.equal(files["agents/maya/AGENTS.md"], p.prompt);
  assert.equal(files["agents/maya/SOUL.md"], p.soul);
  assert.equal(files["TEAM.md"], s.prompt);
  assert.equal(files["teams/engineering/TEAM.md"], s.teams[0].prompt);
  assert.deepEqual(agent.workspace.docs, { system: "AGENTS.md", soul: "SOUL.md", memory: "MEMORY.md" });
  assert.deepEqual(agent.memory, p.memory);
  assert.equal(agent.runtime, "daimon");
  assert.equal(parse(files.Simfile).spawnfile, "./Spawnfile");
  assert.equal(parse(files.Moltnet).server.listen_addr, "127.0.0.1:8787");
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
  const find = (link) => projectForUrl(projects, new URL(link, "https://example.test/"));
  for (const url of ["/canvas", "/agents", "/marketplace", "/?project=one", "/canvas?place=desk", "/canvas?project=gone&place=newsroom"])
    assert.equal(find(url), undefined);
  assert.equal(find("/canvas?place=newsroom"), projects[0]);
  assert.equal(find("/agents?project=two"), projects[1]);
  const canvas = pageUrl("map", "https://example.test/build/", "one");
  assert.equal(pageUrl("agents", canvas), "https://example.test/build/agents?project=one");
  assert.equal(pageUrl("home", canvas), "https://example.test/build/");
});

test("saving a profile from another tab preserves unrelated changes and removals", () => {
  const before = { societies: [demo()], active: "common-ground", favourites: [] },
    a = structuredClone(before),
    b = structuredClone(before);
  a.societies[0].people[0].role = "Editor";
  b.societies[0].people[1].role = "Designer";
  b.societies[0].people.pop();
  const merged = mergeWorkspace(before, a, b);
  assert.equal(merged.societies[0].people[0].role, "Editor");
  assert.equal(merged.societies[0].people[1].role, "Designer");
  assert.equal(merged.societies[0].people.length, 6);
});
