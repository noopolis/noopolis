// Every agent in a catalog sim is a mechanical NPC: the export deploys no agent until one is made an LLM agent.
import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { setAgentMind, type ProjectFiles } from "@noopolis/model";
import { registryDocument } from "../catalog/index.ts";
import { engineModule, sessionInput } from "../live/index.ts";
import { designFiles } from "../export/io.ts";

const AGENT = /^agents\/[^/]+\/Spawnfile$/u;
const isWorld = (name: string): boolean => (name === "Simfile" || name.endsWith("/Simfile")) && !name.startsWith("preview/");
// The committed browser engine, as preview/engine.mjs ships it: it must read the seated organization too.
const bundled = async (): Promise<typeof sessionInput> =>
  ((await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as { sessionInput: typeof sessionInput }).sessionInput;
const runtimeOf = (files: ProjectFiles, name: string): unknown => {
  const runtime = (parse(String(files[name])) as { runtime?: unknown }).runtime;
  return typeof runtime === "object" && runtime ? (runtime as { name?: unknown }).name : runtime;
};

for (const ref of ["skin/metropolis", "society/berlin-alexanderplatz", "society/new-york-times-square"]) {
  test("the " + ref + " export deploys no agent, and one promoted agent exports as the one Daimon agent", async () => {
    const society = registryDocument(ref);
    assert.ok(society.people.length > 1);
    assert.ok(society.people.every((person) => person.runtime === undefined && person.execution === undefined && person.memory === undefined));
    const files = designFiles(society);
    assert.equal(files["Spawnfile"], undefined);
    assert.deepEqual(Object.keys(files).filter((name) => AGENT.test(name)), []);
    // No deployable world links an organization that is not there, nested worlds included.
    for (const name of Object.keys(files).filter(isWorld)) assert.doesNotMatch(String(files[name]), /^spawnfile:/mu, name);
    const seated = Object.keys(files).filter((name) => name.startsWith("preview/organization/agents/") && name.endsWith("/Spawnfile"));
    assert.equal(seated.length, society.people.length);
    assert.deepEqual([...new Set(seated.map((name) => runtimeOf(files, name)))], ["mechanical"]);
    // The exported preview still seats everyone: the session reads the organization live-session.json names.
    for (const read of [sessionInput, await bundled()]) {
      const seats = Object.keys(read(files).manifests).filter((name) => AGENT.test(name));
      assert.equal(seats.length, society.people.length);
    }

    const chosen = society.people[0]!;
    setAgentMind(chosen, { body: "llm" });
    const promoted = designFiles(society);
    assert.deepEqual(Object.keys(promoted).filter((name) => AGENT.test(name)), ["agents/" + chosen.id + "/Spawnfile"]);
    assert.equal(runtimeOf(promoted, "agents/" + chosen.id + "/Spawnfile"), "daimon");
    assert.match(String(promoted["Simfile"]), /^spawnfile: \.\/Spawnfile$/mu);
  });
}
