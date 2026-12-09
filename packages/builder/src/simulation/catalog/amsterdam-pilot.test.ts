import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { agentBody, setAgentMind, validatePopulation, validateSociety, type Society } from "@noopolis/model";
import { populations } from "../../worlds/contract/index.ts";
import { designFiles } from "../export/index.ts";
import { amsterdamPilotSociety } from "./amsterdam-pilot.ts";
import { registryDocument } from "./projects.ts";

test("the Dam pilot is a mechanical dam guide plus a crowd of 200", () => {
  const preset = populations.preset("amsterdam-dam");
  assert.ok(preset);
  const settings = validatePopulation(preset);
  const residents = settings.groups?.find((group) => group.id === "residents");
  assert.equal(residents && "count" in residents.size ? residents.size.count : 0, 200);

  const society = validateSociety(amsterdamPilotSociety());
  assert.equal(society.population, "population/amsterdam-dam");
  assert.equal(society.people.length, 1);
  const agent = society.people[0]!;
  assert.equal(agentBody(society, agent), "mechanical");
  assert.equal(agent.runtime, undefined);
  assert.equal(agent.execution, undefined);
  assert.equal(designFiles(society)["Spawnfile"], undefined, "a sim with no LLM agent exports no organization");

  const fromRegistry = validateSociety(registryDocument("society/amsterdam-pilot"));
  assert.equal(fromRegistry.population, "population/amsterdam-dam");
  assert.equal(fromRegistry.people.length, 1);
  assert.equal(fromRegistry.people[0]!.runtime, undefined);
});

// The guide made an LLM agent, as the Mind tab does.
const promotedPilot = (): Society => {
  const society = validateSociety(amsterdamPilotSociety());
  setAgentMind(society.people[0]!, { body: "llm" });
  return society;
};

async function writePilotExport(dir: string, society: Society = validateSociety(amsterdamPilotSociety())): Promise<void> {
  const files = designFiles(society);
  for (const [name, body] of Object.entries(files)) {
    if (typeof body !== "string") continue;
    const file = path.join(dir, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  }
}

test("the exported Dam pilot, its guide an LLM agent, compiles with Spawnfile", { skip: !process.env.SPAWNFILE_BIN, timeout: 60_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "amsterdam-pilot-"));
  await writePilotExport(dir, promotedPilot());
  const cli = process.env.SPAWNFILE_BIN!;
  const args = ["compile", "./Spawnfile", "--out", "./.compiled"];
  const js = /\.[cm]?js$/u.test(cli);
  execFileSync(js ? process.execPath : cli, js ? [cli, ...args] : args, { cwd: dir, stdio: "pipe" });
});

test("the exported Dam pilot runs one local Simfile tick", { skip: !process.env.SIMFILE_BIN, timeout: 120_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "amsterdam-pilot-"));
  await writePilotExport(dir);
  execFileSync(process.env.SIMFILE_BIN!, ["run", "./Simfile", "--local", "--ticks", "1", "--run-id", "pilot", "--out", "pilot-run"], { cwd: dir, stdio: "pipe" });
});
