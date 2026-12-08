import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { validatePopulation, validateSociety } from "@noopolis/model";
import { populations } from "../../worlds/contract/index.ts";
import { designFiles } from "../export/index.ts";
import { readAgentModel } from "@noopolis/model";
import { amsterdamPilotSociety } from "./amsterdam-pilot.ts";
import { registryDocument } from "./projects.ts";

test("the Dam pilot is one Grok agent on Daimon plus a crowd of 200", () => {
  const preset = populations.preset("amsterdam-dam");
  assert.ok(preset);
  const settings = validatePopulation(preset);
  const residents = settings.groups?.find((group) => group.id === "residents");
  assert.equal(residents && "count" in residents.size ? residents.size.count : 0, 200);

  const society = validateSociety(amsterdamPilotSociety());
  assert.equal(society.population, "population/amsterdam-dam");
  assert.equal(society.people.length, 1);
  const agent = society.people[0]!;
  const runtime = agent.runtime;
  assert.equal(typeof runtime === "string" ? runtime : runtime?.name, "daimon");
  assert.equal(typeof runtime === "object" && runtime ? runtime.options?.engine : undefined, "grok");
  const model = readAgentModel(agent);
  assert.equal(model?.provider, "xai");
  assert.equal(model?.auth?.method, "grok");

  const fromRegistry = validateSociety(registryDocument("society/amsterdam-pilot"));
  assert.equal(fromRegistry.population, "population/amsterdam-dam");
  assert.equal(fromRegistry.people.length, 1);
});

async function writePilotExport(dir: string): Promise<void> {
  const files = designFiles(validateSociety(amsterdamPilotSociety()));
  for (const [name, body] of Object.entries(files)) {
    if (typeof body !== "string") continue;
    const file = path.join(dir, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  }
}

test("the exported Dam pilot compiles with Spawnfile", { skip: !process.env.SPAWNFILE_BIN, timeout: 60_000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "amsterdam-pilot-"));
  await writePilotExport(dir);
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
