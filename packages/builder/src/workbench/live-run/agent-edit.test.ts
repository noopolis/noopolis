import assert from "node:assert/strict";
import { test } from "vitest";
import { demo, readAgentModel } from "@noopolis/model";
import { applyLiveRunAgentChange } from "./LiveRunPanel.tsx";

const HASH_1 = "1".repeat(64);
const HASH_2 = "2".repeat(64);

test("applyLiveRunAgentChange sends expectedHash and leaves project.people untouched on 409 conflict", async () => {
  const project = demo();
  const person = project.people[0];
  assert.ok(person);
  person.runtime = "openclaw";
  person.execution = { model: { primary: { provider: "openai", name: "gpt-4o", auth: { method: "api_key" } } } };
  const snapshot = structuredClone(person);
  let synced = 0;

  // Missing hash in agentFiles refuses before calling server.
  await assert.rejects(
    applyLiveRunAgentChange(
      project,
      person.id,
      { runtime: "picoclaw" },
      {},
      async () => {
        throw new Error("should not call server without hash");
      },
      () => {
        synced += 1;
      },
    ),
    /No root Spawnfile/,
  );
  assert.deepEqual(person, snapshot);
  assert.equal(synced, 0);

  const agentFiles = { [person.id]: { file: "agents/Custom_Dir/Spawnfile", hash: HASH_1 } };

  // Server 409 conflict leaves person untouched and skips sync.
  let sentHash = "";
  await assert.rejects(
    applyLiveRunAgentChange(
      project,
      person.id,
      { runtime: "picoclaw", model: { provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" } } },
      agentFiles,
      async (req) => {
        sentHash = req.expectedHash;
        throw new Error("409 Conflict: The agent Spawnfile changed on disk.");
      },
      () => {
        synced += 1;
      },
    ),
    /409 Conflict/,
  );
  assert.equal(sentHash, HASH_1);
  assert.deepEqual(person, snapshot);
  assert.equal(synced, 0);

  // On success, person updates with server response, awaits onAgentSaved, and returns the new hash.
  const saved = await applyLiveRunAgentChange(
    project,
    person.id,
    { runtime: "picoclaw", model: { provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" } } },
    agentFiles,
    async (req) => {
      assert.equal(req.expectedHash, HASH_1);
      return {
        ok: true,
        file: "agents/Custom_Dir/Spawnfile",
        agentId: req.agentId,
        hash: HASH_2,
        runtime: "picoclaw",
        execution: {
          sandbox: { mode: "strict" },
          model: { primary: { provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" } } },
        },
      };
    },
    async () => {
      synced += 1;
    },
  );
  assert.deepEqual(saved, { file: "agents/Custom_Dir/Spawnfile", hash: HASH_2, personName: person.name });
  assert.equal(person.runtime, "picoclaw");
  assert.deepEqual(readAgentModel(person), {
    provider: "anthropic",
    name: "claude-sonnet-4-5",
    auth: { method: "claude-code" },
  });
  assert.equal(synced, 1);
});
