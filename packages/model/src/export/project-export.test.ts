import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { ward } from "../civics/civics-test-support.ts";
import { agentBody, setAgentMind } from "../project/agent-body.ts";
import { demo } from "../project/model.ts";
import type { ProjectFiles, Society } from "../project/schema.ts";
import { validateSociety } from "../project/validation.ts";
import { BROWSER_BODY_RUNTIME, compileBrowserSession, compileProject } from "./project-export.ts";

// A preview session like the street skins add: a world that links the organization, and the session settings.
const preview = (): Record<string, string> => ({
  "preview/Simfile": 'simfile_version: "0.2"\nname: ward\nspawnfile: ../Spawnfile\nclock:\n  seed: ward\n  tick: 1s\n',
  "live-session.json": JSON.stringify({ world: "preview/Simfile", ticks: 10 }),
});
const agents = (files: ProjectFiles, prefix = ""): string[] =>
  Object.keys(files).filter((path) => path.startsWith(prefix + "agents/") && path.endsWith("/Spawnfile")).sort();
const runtimeOf = (files: ProjectFiles, path: string): unknown => (parse(String(files[path])) as { runtime?: unknown }).runtime;

test("a simulation of mechanical bodies exports no agents and keeps the browser's organization in its preview", () => {
  const files = compileProject(ward(), preview);
  assert.deepEqual(agents(files), []);
  assert.equal(files.Spawnfile, undefined);
  assert.doesNotMatch(String(files.Simfile), /^spawnfile:/mu);
  assert.deepEqual(agents(files, "preview/organization/"), ["preview/organization/agents/ada/Spawnfile",
    "preview/organization/agents/bo/Spawnfile", "preview/organization/agents/cy/Spawnfile"]);
  for (const path of agents(files, "preview/organization/")) assert.equal(runtimeOf(files, path), BROWSER_BODY_RUNTIME);
  assert.match(String(files["preview/Simfile"]), /^spawnfile: \.\.\/Spawnfile$/mu, "the preview world is exported as authored");
  assert.equal(JSON.parse(String(files["live-session.json"])).organization, "preview/organization/Spawnfile");
});

test("promoting one agent exports exactly one Daimon agent and the teams that hold it", () => {
  const society = ward(), mayor = society.people.find((p) => p.id === "ada");
  assert.ok(mayor);
  setAgentMind(mayor, { body: "llm" });
  const files = compileProject(society, preview);
  assert.deepEqual(agents(files), ["agents/ada/Spawnfile"]);
  assert.equal(runtimeOf(files, "agents/ada/Spawnfile"), "daimon");
  assert.deepEqual(Object.keys(files).filter((path) => /^teams\/[^/]+\/Spawnfile$/u.test(path)), ["teams/hall/Spawnfile"]);
  assert.match(String(files.Simfile), /^spawnfile: \.\/Spawnfile$/mu);
  // The browser still seats everyone: the LLM agent on its runtime, the others as mechanical bodies.
  const browser = compileBrowserSession(society, preview);
  assert.deepEqual(agents(browser).map((path) => runtimeOf(browser, path)), ["daimon", BROWSER_BODY_RUNTIME, BROWSER_BODY_RUNTIME]);
});

test("demoting an agent drops its runtime, model and memory; promoting picks Daimon unless a runtime is set", () => {
  const society = ward(), person = society.people[0];
  assert.ok(person);
  setAgentMind(person, { body: "llm" });
  assert.equal(person.runtime, "daimon");
  Object.assign(person, { runtime: "picoclaw", execution: { model: { primary: { provider: "openai", name: "x" } } }, memory: [] });
  setAgentMind(person, { voice: true });
  assert.equal(person.runtime, "picoclaw");
  setAgentMind(person, { body: "mechanical" });
  assert.deepEqual([person.runtime, person.execution, person.memory, person.mind], [undefined, undefined, undefined, { voice: true }]);
});

test("saved simulations open with every person mechanical; organizations keep their agents", () => {
  const sim: Society = { ...ward(), people: ward().people.map((p) => ({ ...p, runtime: "picoclaw", memory: [] })) };
  validateSociety(sim);
  assert.ok(sim.people.every((p) => p.runtime === undefined && p.memory === undefined && agentBody(sim, p) === "mechanical"));
  const org = demo();
  org.people[0]!.runtime = "picoclaw";
  org.projectType = "organization";
  org.rootGroupId = org.teams.find((t) => t.parentId === null)?.id;
  assert.equal(agentBody(org, org.people[0]!), "llm");
});

test("a group nobody is in stays a place in the world and never stops the export", () => {
  const society = ward();
  society.teams.push({ ...society.teams[0]!, id: "jordaan-cafe", name: "Jordaan Cafe", parentId: null, leadId: null, mode: "swarm" });
  society.teams.push({ ...society.teams[0]!, id: "cafe-staff", name: "Cafe staff", parentId: "jordaan-cafe", leadId: null, mode: "hierarchical" });
  let seen: Society | undefined;
  const files = compileBrowserSession(society, (design) => { seen = design; return preview(); });
  assert.ok(files.Spawnfile, "the organization compiles");
  assert.ok(!Object.keys(files).some((path) => path.includes("jordaan-cafe") || path.includes("cafe-staff")), "the empty groups are not agent teams");
  assert.ok(seen?.teams.some((team) => team.id === "jordaan-cafe"), "the live world still sees the cafe as a place");
  assert.doesNotThrow(() => compileProject(society, preview));
});

test("a design saved with an older runtime or engine still loads, and Daimon's engine follows the agent's model", () => {
  const model = (provider: string) => ({ model: { primary: { provider, name: "m" } } });
  const saved = ward();
  saved.people = saved.people.map((person, index) => ({
    ...person, mind: { body: "llm" },
    ...[
      { runtime: { name: "daimon", options: { engine: "grok" } }, execution: model("openai") },
      { runtime: "daimon", execution: model("xai") },
      { runtime: "openclaw", execution: model("google") },
    ][index],
  }));
  const society = validateSociety(saved);
  const files = compileProject(society, preview);
  assert.deepEqual(agents(files).map((path) => runtimeOf(files, path)),
    ["daimon", { name: "daimon", options: { engine: "grok" } }, "openclaw"]);
  const google = society.people[0];
  assert.ok(google);
  google.execution = model("google");
  assert.deepEqual(runtimeOf(compileProject(society, preview), "agents/ada/Spawnfile"), { name: "daimon", options: { engine: "agy" } });
});
