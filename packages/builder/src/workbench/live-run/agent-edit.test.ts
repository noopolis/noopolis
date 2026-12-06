import assert from "node:assert/strict";
import { test } from "vitest";
import { demo, readAgentModel } from "@noopolis/model";
import { applyLiveRunAgentChange } from "./LiveRunPanel.tsx";

test("applyLiveRunAgentChange leaves project.people untouched when the targeted edit fails (409)", async () => {
  const project = demo();
  const person = project.people[0];
  assert.ok(person);
  person.runtime = "openclaw";
  person.execution = { model: { primary: { provider: "openai", name: "gpt-4o", auth: { method: "api_key" } } } };
  const snapshot = structuredClone(person);
  let synced = 0;

  await assert.rejects(
    applyLiveRunAgentChange(
      project,
      person.id,
      { runtime: "picoclaw", model: { provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" } } },
      async () => {
        throw new Error("409 Conflict: No root Spawnfile found.");
      },
      () => {
        synced += 1;
      },
    ),
    /409 Conflict/,
  );

  // Person is not mutated and workspace sync is never invoked on failure.
  assert.deepEqual(person, snapshot);
  assert.equal(synced, 0);

  // On success, person updates with server response and syncs with the returned revision.
  let syncedRev: string | undefined;
  const saved = await applyLiveRunAgentChange(
    project,
    person.id,
    { runtime: "picoclaw", model: { provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" } } },
    async (req) => ({
      ok: true,
      file: "agents/Custom_Dir/Spawnfile",
      agentId: req.agentId,
      runtime: "picoclaw",
      execution: {
        sandbox: { mode: "strict" },
        model: { primary: { provider: "anthropic", name: "claude-sonnet-4-5", auth: { method: "claude-code" } } },
      },
      revision: "rev-2",
    }),
    (_proj, rev) => {
      synced += 1;
      syncedRev = rev;
    },
  );
  assert.deepEqual(saved, { file: "agents/Custom_Dir/Spawnfile", personName: person.name });
  assert.equal(person.runtime, "picoclaw");
  assert.deepEqual(readAgentModel(person), {
    provider: "anthropic",
    name: "claude-sonnet-4-5",
    auth: { method: "claude-code" },
  });
  assert.equal(synced, 1);
  assert.equal(syncedRev, "rev-2");
});
