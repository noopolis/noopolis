// Every agent in a catalog sim is a mechanical NPC: the export deploys no agent until one is made an LLM agent.
import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { setAgentMind, type ProjectFiles } from "@noopolis/model";
import { registryDocument } from "../catalog/index.ts";
import { sessionInput } from "../live/index.ts";
import { designFiles } from "../export/io.ts";

const AGENT = /^agents\/[^/]+\/Spawnfile$/u;
const runtimeOf = (files: ProjectFiles, name: string): unknown => {
  const runtime = (parse(String(files[name])) as { runtime?: unknown }).runtime;
  return typeof runtime === "object" && runtime ? (runtime as { name?: unknown }).name : runtime;
};

for (const ref of ["skin/metropolis", "society/berlin-alexanderplatz"]) {
  test("the " + ref + " export deploys no agent, and one promoted agent exports as the one Daimon agent", () => {
    const society = registryDocument(ref);
    assert.ok(society.people.length > 1);
    assert.ok(society.people.every((person) => person.runtime === undefined && person.execution === undefined && person.memory === undefined));
    const files = designFiles(society);
    assert.equal(files["Spawnfile"], undefined);
    assert.deepEqual(Object.keys(files).filter((name) => AGENT.test(name)), []);
    assert.doesNotMatch(String(files["Simfile"] ?? ""), /^spawnfile:/mu);
    const seated = Object.keys(files).filter((name) => name.startsWith("preview/organization/agents/") && name.endsWith("/Spawnfile"));
    assert.equal(seated.length, society.people.length);
    assert.deepEqual([...new Set(seated.map((name) => runtimeOf(files, name)))], ["mechanical"]);
    // The exported preview still seats everyone: the session reads the organization live-session.json names.
    const seats = Object.keys(sessionInput(files).manifests).filter((name) => AGENT.test(name));
    assert.equal(seats.length, society.people.length);

    const chosen = society.people[0]!;
    setAgentMind(chosen, { body: "llm" });
    const promoted = designFiles(society);
    assert.deepEqual(Object.keys(promoted).filter((name) => AGENT.test(name)), ["agents/" + chosen.id + "/Spawnfile"]);
    assert.equal(runtimeOf(promoted, "agents/" + chosen.id + "/Spawnfile"), "daimon");
    assert.match(String(promoted["Simfile"]), /^spawnfile: \.\/Spawnfile$/mu);
  });
}
