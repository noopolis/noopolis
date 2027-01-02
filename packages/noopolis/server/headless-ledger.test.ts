import assert from "node:assert/strict";
import { test } from "vitest";
import { loadMindModule, societyModule } from "@noopolis/builder/society";
import { runLedgers } from "./headless-ledger.ts";

test("compression and switching between two people preserves each byte and every parent", async () => {
  const ledgerFor = runLedgers(64);
  const a = ledgerFor(), b = ledgerFor(), path = "memory/events.jsonl";
  assert.notEqual(a.key(path), b.key(path));
  const ids: string[] = [];
  let expected = "";
  for (let i = 0; i < 35; i++) {
    const id = "event-" + i;
    const line = JSON.stringify({ seq: i + 1, id, text: "¿Mate, Lucía? 🧉", parentEventIds: ids }) + "\n";
    ids.push(id);
    await a.appendLines(path, line);
    expected += line;
    assert.equal(await a.readText(path), expected);
    await a.appendLines(path, "\n");
    expected += "\n";
    await b.appendLines(path, "b".repeat(94));
    assert.equal(await b.readText(path), "b".repeat(94 * (i + 1)));
    assert.equal(await a.readText(path), expected);
  }
  const paired = ["p".repeat(64) + "\ud83e", "\uddc9"];
  for (const part of paired) await a.appendLines(path, part);
  assert.equal(await a.readText(path), expected + paired.join(""));
  await a.truncate(path);
  assert.equal(await a.readText(path), "");
  assert.equal(await b.readText(path), "b".repeat(94 * 35));
});

test("a failed writer releases its queue and a marker can be claimed only once", async () => {
  const ledger = runLedgers(3)();
  const job = ledger.withLock("x", async file => {
    await file.appendLines("A");
    await Promise.resolve();
    await file.appendLines("B");
    assert.equal(await file.readText(), "AB");
    throw Error("interrupted");
  });
  const done = ledger.appendLines("x", "C");
  await assert.rejects(job, /interrupted/);
  await done;
  assert.equal(await ledger.readText("x"), "ABC");
  const results = await Promise.allSettled([ledger.createExclusive("y"), ledger.createExclusive("y")]);
  assert.deepEqual(results.map(r => r.status), ["fulfilled", "rejected"]);
  await assert.rejects(ledger.createExclusive("y"), { code: "EEXIST" });
  await ledger.truncate("y");
  await assert.rejects(ledger.createExclusive("y"), { code: "EEXIST" });
});

test("the pinned runtime actually opens the supplied ledger and preserves a causal wake", async () => {
  const mind = societyModule({ ...await loadMindModule() });
  const ledgerFor = runLedgers(16), ledger = ledgerFor();
  const bank = mind.openBrowserMemory({ agentId: "actor", runId: "local", ledger: "memory", ledgerFor: () => ledger });
  assert.equal(bank.ledger, ledger);
  const wake = await bank.runtime.prepareTurn({ eventId: "daimon:test-1", kind: "schedule", text: "Look out the window" });
  assert.match(wake.promptText, /window/);
  assert.match(await ledger.readText("memory/causal.jsonl"), /daimon:test-1/);
});
