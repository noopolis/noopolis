import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "vitest";
import { compileProject } from "../export/project-export.ts";
import { setAgentMind } from "../project/agent-body.ts";
import { demo } from "../project/model.ts";
import { FORMAT } from "../project/model-schema.ts";
import { readSource } from "./import.ts";

test("reopening a sim keeps the model its LLM agent's Spawnfile was given and leaves its NPCs bodies", async (t: TestContext) => {
  const folder = await mkdtemp(path.join(tmpdir(), "noopolis-llm-agent-"));
  t.onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const society = demo();
  const [agent, npc] = society.people;
  assert.ok(agent && npc);
  setAgentMind(agent, { body: "llm" });
  const files = compileProject(society, () => ({}));
  // The design on disk predates the model edit, which the Live run panel writes into the agent's Spawnfile only.
  const model = { primary: { provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" } } };
  files["agents/" + agent.id + "/Spawnfile"] += "execution: " + JSON.stringify({ model }) + "\n";
  files.Simfile = 'simfile_version: "0.2"\nname: studio\nclock:\n  seed: studio\n  tick: 1s\n';
  files["noopolis.json"] = JSON.stringify({ format: FORMAT, society });
  for (const [name, body] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(folder, name)), { recursive: true });
    await writeFile(path.join(folder, name), body);
  }
  const opened = (await readSource(folder, () => ({}))).society;
  const reopened = opened?.people.find((person) => person.id === agent.id);
  assert.deepEqual(reopened?.execution, { model });
  assert.deepEqual(reopened?.mind, { body: "llm" });
  const body = opened?.people.find((person) => person.id === npc.id);
  assert.equal(body?.mind, undefined);
  assert.equal(body?.runtime, undefined);
});
