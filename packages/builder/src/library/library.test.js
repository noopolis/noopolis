import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { emptyWorkspace, FORMAT } from "@noopolis/model";
import { mergeWorkspace } from "@noopolis/model";
import { blankProject, captureTemplate } from "../simulation/catalog/index.ts";
import { AGENT_FORMAT, ASSET_FORMAT, LIBRARY_FORMAT, readDefinition, readLibrary } from "./library-format.js";
import { createLibraryStore, entryRef } from "./library-store.js";
import { libraryGroups, personalLibrary } from "./library-items.js";

const url = "https://studio.example/library.json";
const profile = { id: "relay", name: "Relay", role: "Editor", prompt: "Check the source.", seed: "The night shift meets at nine." };
const agent = { id: "relay", name: "Relay", kind: "agent", url: "./relay.json" };
const index = (...entries) => ({ format: LIBRARY_FORMAT, id: "desk", name: "Night desk", entries });
const definition = { format: AGENT_FORMAT, agent: profile };
const makeStore = () => {
  let data = emptyWorkspace();
  return { get: () => data, store: createLibraryStore(() => data, (next) => { data = next; }) };
};
function response(json, final, ok = true) {
  return { ok, status: ok ? 200 : 404, url: final, json: async () => structuredClone(json) };
}

test("an index validates unique typed entries and resolves links against the index address", () => {
  const relative = readLibrary(index(agent), url);
  assert.equal(relative.entries[0].url, "https://studio.example/relay.json");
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
  const requests = [];
  let broken = false;
  t.onTestFinished(() => vi.unstubAllGlobals());
  vi.stubGlobal("fetch", async (input, options) => {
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
  const ref = entryRef(first, agent);
  assert.notEqual(ref, entryRef(second, agent));
  const used = await store.resolve(ref);
  assert.equal(used.agent.prompt, profile.prompt);
  assert.equal(requests.at(-1), "https://cdn.example/desk/relay.json");
  used.agent.prompt = "Local edit";
  assert.equal((await store.resolve(ref)).agent.prompt, profile.prompt);
  assert.equal(requests.length, 3);
  const cached = structuredClone(get());
  broken = true;
  await assert.rejects(store.refresh(first), /Duplicate/);
  assert.deepEqual(get(), cached);
  broken = false;
  await store.refresh(first);
  assert.equal(get().libraries.length, 2);
  assert.equal(entryRef(get().libraries.find((l) => l.id === url), agent), ref);
  store.remove(url);
  await assert.rejects(store.resolve(ref), /no longer/);
  assert.equal((await store.resolve(entryRef(second, agent))).agent.prompt, profile.prompt);
  assert.equal(used.agent.prompt, "Local edit");
});

test("a slow definition cannot restore a refreshed or removed library or attach obsolete content", async (t) => {
  const { store, get } = makeStore();
  const source = store.fromFile(index({ ...agent, url }));
  const [library] = get().libraries;
  let finish;
  t.onTestFinished(() => vi.unstubAllGlobals());
  vi.stubGlobal("fetch", () => new Promise((resolve) => { finish = resolve; }));
  const pending = store.resolve(entryRef(library, agent));
  store.remove(source);
  finish(response(definition, url));
  await assert.rejects(pending, /library changed/);
  assert.deepEqual(get().libraries, []);
  const base = { ...emptyWorkspace(), libraries: [library] };
  const stale = { ...base, libraries: [{ ...library, entries: [] }] };
  assert.deepEqual(mergeWorkspace(base, stale, get()).libraries, []);
});

test("a named personal JSON file round trips only saved entries and carries standalone tools and prompts", () => {
  const data = emptyWorkspace();
  const project = blankProject("Night desk", "organization");
  project.prompt = "Stories need two sources."; project.sceneRenderer = "building";
  data.societies.push(project, blankProject("Unshared", "team"));
  data.favourites.push(captureTemplate(project, project.teams[0]));
  data.savedAgents.push({ id: "profile-relay", name: profile.name, description: profile.role, definition });
  assert.equal(libraryGroups(data, "personal").agents[0].kind, "agent");
  data.catalog = [{ id: "my-reader", kind: "toolset", name: "My reader", members: [{ id: "society-web", tools: ["read"] }] }];
  const manifest = personalLibrary(data, "Night Shift");
  assert.equal(manifest.id, "night-shift");
  assert.deepEqual(manifest.entries.map((e) => e.kind), ["organization", "agent", "toolset"]);
  assert.equal(manifest.entries[0].definition.society.prompt, project.prompt);
  assert.equal(manifest.entries[0].definition.society.sceneRenderer, "building");
  assert.equal(manifest.entries[1].definition.agent.seed, profile.seed);
  assert.deepEqual(manifest.entries[2].definition.asset.connections[0].tools, ["read"]);
  assert.equal(manifest.entries[2].definition.format, ASSET_FORMAT);
  assert.doesNotMatch(JSON.stringify(manifest), /Unshared/);
  const { store, get } = makeStore();
  const id = store.fromFile(manifest);
  assert.equal(libraryGroups(get(), id).agents[0].name, "Relay");
  store.fromFile(manifest);
  assert.equal(get().libraries.length, 1);
});
