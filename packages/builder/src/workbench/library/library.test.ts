import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { AGENT_FORMAT, ASSET_FORMAT, emptyWorkspace, FORMAT, LIBRARY_FORMAT, mergeWorkspace, readDefinition, readLibrary, type AgentDefinition, type LibraryDefinition } from "@noopolis/model";
import {
  blankProject, captureTemplate, entryRef, libraryGroups, personalLibrary, type LibraryWorkspace,
} from "../../simulation/catalog/index.ts";
import { createLibraryStore } from "./library-store.ts";

const url = "https://studio.example/library.json";
const profile = { id: "relay", name: "Relay", role: "Editor", prompt: "Check the source.", seed: "The night shift meets at nine." };
const agent = { id: "relay", name: "Relay", kind: "agent", url: "./relay.json" };
const index = (...entries: unknown[]): unknown => ({ format: LIBRARY_FORMAT, id: "desk", name: "Night desk", entries });
const definition = { format: AGENT_FORMAT, agent: profile };
const workspace = (): LibraryWorkspace => ({ ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] });
const makeStore = () => {
  let data = workspace();
  return { get: () => data, store: createLibraryStore(() => data, (next) => { data = next; }) };
};
// A resolved entry's agent definition.
function agentOf(resolved: LibraryDefinition): AgentDefinition {
  if (!("agent" in resolved)) throw Error("Expected an agent definition.");
  return resolved;
}
const relayDefinition = agentOf(readDefinition("agent", definition));

function response(json: unknown, final: string, ok = true) {
  return { ok, status: ok ? 200 : 404, url: final, json: async () => structuredClone(json) };
}

test("an index validates unique typed entries and resolves links against the index address", () => {
  const relative = readLibrary(index(agent), url);
  assert.equal(relative.entries[0]?.url, "https://studio.example/relay.json");
  for (const bad of [
    index(agent, agent), index({ ...agent, kind: "unknown" }), index({ ...agent, kind: ["agent"] }),
    index({ ...agent, definition }), index({ ...agent, url: "file:///tmp/private" }), index({ ...agent, url: "https://name:pass@example.org/" }),
    index({ id: "empty", kind: "agent", name: "Empty" }), index({ id: "relay", kind: "team", name: "Relay", definition }),
  ]) assert.throws(() => readLibrary(bad, url));
  assert.throws(() => readLibrary(index(agent)), /HTTP or HTTPS/);
  const team = blankProject("Night desk", "organization");
  assert.throws(() => readDefinition("society", { format: FORMAT, society: team }), /does not match/);
});

test("each author owns a namespace; refresh and removal leave working copies and other sources alone", async (t) => {
  const { store, get } = makeStore();
  const other = "https://second.example/list.json";
  const requests: string[] = [];
  let broken = false;
  t.onTestFinished(() => { vi.unstubAllGlobals(); });
  vi.stubGlobal("fetch", async (input: string, options: RequestInit) => {
    assert.equal(options.credentials, "omit");
    requests.push(input);
    if (input === url) return response(broken ? index(agent, agent) : index(agent), "https://cdn.example/desk/index.json");
    if (input === other) return response(index(agent), other);
    return response(definition, input);
  });
  await store.fromUrl(url);
  await store.fromUrl(other);
  assert.deepEqual(requests, [url, other]);
  const [first, second] = get().libraries;
  assert.ok(first && second);
  const ref = entryRef(first, agent);
  assert.notEqual(ref, entryRef(second, agent));
  const used = agentOf(await store.resolve(ref));
  assert.equal(used.agent.prompt, profile.prompt);
  assert.equal(requests.at(-1), "https://cdn.example/desk/relay.json");
  used.agent.prompt = "Local edit";
  assert.equal(agentOf(await store.resolve(ref)).agent.prompt, profile.prompt);
  assert.equal(requests.length, 3);
  const cached = structuredClone(get());
  broken = true;
  await assert.rejects(store.refresh(first), /Duplicate/);
  assert.deepEqual(get(), cached);
  broken = false;
  await store.refresh(first);
  assert.equal(get().libraries.length, 2);
  const refreshed = get().libraries.find((l) => l.id === url);
  assert.ok(refreshed);
  assert.equal(entryRef(refreshed, agent), ref);
  store.remove(url);
  await assert.rejects(store.resolve(ref), /no longer/);
  assert.equal(agentOf(await store.resolve(entryRef(second, agent))).agent.prompt, profile.prompt);
  assert.equal(used.agent.prompt, "Local edit");
});

test("a slow definition cannot restore a refreshed or removed library or attach obsolete content", async (t) => {
  const { store, get } = makeStore();
  const source = store.fromFile(index({ ...agent, url }));
  const [library] = get().libraries;
  assert.ok(library);
  let finish: (value: unknown) => void = () => {};
  t.onTestFinished(() => { vi.unstubAllGlobals(); });
  vi.stubGlobal("fetch", () => new Promise((resolve) => { finish = resolve; }));
  const pending = store.resolve(entryRef(library, agent));
  store.remove(source);
  finish(response(definition, url));
  await assert.rejects(pending, /library changed/);
  assert.deepEqual(get().libraries, []);
  const base: LibraryWorkspace = { ...workspace(), libraries: [library] };
  const stale: LibraryWorkspace = { ...base, libraries: [{ ...library, entries: [] }] };
  assert.deepEqual(mergeWorkspace(base, stale, get()).libraries, []);
});

test("a named personal JSON file round trips only saved entries and carries standalone tools and prompts", () => {
  const data = workspace();
  const project = blankProject("Night desk", "organization");
  project.prompt = "Stories need two sources."; project.sceneRenderer = "building";
  data.societies.push(project, blankProject("Unshared", "team"));
  data.favourites.push(captureTemplate(project, project.teams[0] ?? project));
  data.savedAgents.push({ id: "profile-relay", name: profile.name, description: profile.role, definition: relayDefinition });
  assert.equal(libraryGroups(data, "personal").agents?.[0]?.kind, "agent");
  data.catalog = [{ id: "my-reader", kind: "toolset", name: "My reader", members: [{ id: "society-web", tools: ["read"] }] }];
  const manifest = personalLibrary(data, "Night Shift");
  assert.equal(manifest.id, "night-shift");
  assert.deepEqual(manifest.entries.map((e) => e.kind), ["organization", "agent", "toolset"]);
  const [design, saved, tools] = manifest.entries.map((e) => e.definition);
  assert.ok(design && "society" in design && saved && "agent" in saved && tools && "asset" in tools);
  assert.equal(design.society.prompt, project.prompt);
  assert.equal(design.society.sceneRenderer, "building");
  assert.equal(saved.agent.seed, profile.seed);
  assert.deepEqual(tools.asset.connections?.[0]?.tools, ["read"]);
  assert.equal(tools.format, ASSET_FORMAT);
  assert.doesNotMatch(JSON.stringify(manifest), /Unshared/);
  const { store, get } = makeStore();
  const id = store.fromFile(manifest);
  assert.equal(libraryGroups(get(), id).agents?.[0]?.name, "Relay");
  store.fromFile(manifest);
  assert.equal(get().libraries.length, 1);
});
