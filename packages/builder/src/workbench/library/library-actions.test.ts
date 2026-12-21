import assert from "node:assert/strict";
import { test } from "vitest";
import { DEFAULT_BANKING, emptySociety, emptyWorkspace, readDefinition, readLibrary, type Person } from "@noopolis/model";
import { personalLibrary, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { addAgent, saveAgent } from "./library-actions.tsx";
import { createLibraryStore } from "./library-store.ts";

const loadout = {
  items: [{ id: "cash", kind: "money" as const, label: "cash", count: 40 }, { id: "debit", kind: "token" as const, label: "debit card", count: 1 }],
  clothes: { preset: "warm" }, bank: { balance: 300 },
};
const ada: Person = { id: "ada", name: "Ada", role: "Baker", portrait: -1, traits: [], story: "", goal: "", instructions: "", tools: [], teamIds: [], ...loadout };
const workspace = (): LibraryWorkspace => ({ ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] });
const city = (packages: boolean) => ({ ...emptySociety("Town"), ...(packages && { liveSession: { banking: DEFAULT_BANKING, clothing: {} } }) });

test("saving an agent keeps its loadout, through My library and its export", () => {
  const saved = saveAgent(workspace(), city(true), ada).savedAgents[0]?.definition.agent;
  assert.deepEqual({ items: saved?.items, clothes: saved?.clothes, bank: saved?.bank }, loadout);
  let data = workspace();
  const store = createLibraryStore(() => data, (next) => { data = next; });
  store.saveProfile(ada, null);
  assert.deepEqual(data.savedAgents[0]?.definition.agent.items, loadout.items);
  const exported = readLibrary(JSON.parse(JSON.stringify(personalLibrary(data, "Mine"))));
  const entry = exported.entries[0]?.definition;
  const agent = entry && "agent" in entry ? readDefinition("agent", entry) : undefined;
  assert.ok(agent && "agent" in agent);
  assert.deepEqual({ items: agent.agent.items, clothes: agent.agent.clothes, bank: agent.agent.bank }, loadout);
});

test("adding a saved agent brings its loadout, kept whole in a city without the packages", () => {
  for (const packages of [true, false]) {
    const project = city(packages);
    const definition = saveAgent(workspace(), city(true), ada).savedAgents[0]?.definition;
    assert.ok(definition);
    const added = addAgent(project, definition.agent, project.rootGroupId ?? null);
    assert.notEqual(added.id, "ada");
    assert.deepEqual({ items: added.items, clothes: added.clothes, bank: added.bank }, loadout);
  }
});
