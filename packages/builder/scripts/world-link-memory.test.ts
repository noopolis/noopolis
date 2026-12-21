// Linked worlds keep agent memory apart: with Amsterdam sending Berlin its weather, a sentinel memory planted in
// one city's resident never reaches the other city's resident, its recall, its Mneme ledger or its session input.
// The banks are real Mneme ledgers opened through Daimon's memory tools, in memory; no model runs.
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { amsterdamSociety, berlinSociety } from "../src/simulation/cities/index.ts";
import { engineModule, linkedInput, prepareSession, type WeatherEngine } from "../src/simulation/live/index.ts";
import { loadMindModule } from "./mind-payload.ts";
import { addMemory, listMemories, memoryLedgerFiles, withMemoryTurn } from "./society-memory.ts";
import { societyModule } from "./society-payload.ts";

const must = <T>(value: T | null | undefined): T => { if (value === undefined || value === null) throw Error("Expected a value"); return value; };
const loadEngine = async (): Promise<WeatherEngine> => import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));

const AMS = "Sentinel AMS-7F3C: the spare key to the canal house is under the blue tile.";
const BER = "Sentinel BER-2A9D: the bike lock code at the Spree bridge is 4417.";

describe("linked worlds and agent memory", () => {
  test("a sentinel memory stays in its own city's resident while weather crosses", { timeout: 300_000 }, async () => {
    const amsterdam = amsterdamSociety(), berlin = berlinSociety();
    // Banks are kept per agent id, so the two cities must not share one.
    const ids = new Set(amsterdam.people.map((person) => person.id));
    assert.deepEqual(berlin.people.filter((person) => ids.has(person.id)).map((person) => person.id), []);
    const here = must(amsterdam.people[0]).id, there = must(berlin.people[0]).id;
    const mind = societyModule({ ...await loadMindModule() });
    await addMemory(mind, here, AMS);
    await addMemory(mind, there, BER);

    // The link applies: Berlin's session takes Amsterdam's weather, and neither sentinel is anywhere in its input.
    const source = must(prepareSession(amsterdam).input), target = must(prepareSession(berlin).input);
    const linked = linkedInput(await loadEngine(), { id: "wm1", source: amsterdam.id, target: berlin.id, carries: "weather", every: 60, state: "active" }, target, source);
    assert.notEqual(linked.world, target.world);
    const text = JSON.stringify(linked);
    for (const sentinel of ["AMS-7F3C", "BER-2A9D", "blue tile"]) assert.ok(!text.includes(sentinel), sentinel);

    // Each resident keeps exactly its own memory.
    assert.deepEqual((await listMemories(mind, here)).map((memory) => memory.text), [AMS]);
    assert.deepEqual((await listMemories(mind, there)).map((memory) => memory.text), [BER]);
    // Recall: the same question surfaces the key in Amsterdam and nothing of it in Berlin.
    const ask = "Where is the spare key to the canal house?";
    const recall = (agent: string): Promise<string> => withMemoryTurn(mind, agent, "manual", ask, async (_bank, prompt) => prompt);
    assert.match(await recall(here), /blue tile/);
    const elsewhere = await recall(there);
    assert.ok(!elsewhere.includes("blue tile") && !elsewhere.includes("AMS-7F3C"), elsewhere);
    // Ledgers: Berlin's Mneme files never name Amsterdam's sentinel, nor Amsterdam's Berlin's.
    const ledger = async (agent: string): Promise<string> => (await memoryLedgerFiles(mind, agent)).map((file) => file.text).join("\n");
    assert.ok(!(await ledger(there)).includes("AMS-7F3C"));
    assert.ok(!(await ledger(here)).includes("BER-2A9D"));
    assert.ok((await ledger(here)).includes("AMS-7F3C"), "positive control: the sentinel is in its own ledger");
  });
});
