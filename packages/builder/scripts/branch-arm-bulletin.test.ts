import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "vitest";
import { branch, cafe, evidence, governed } from "./branch-arm-test-support.ts";

test("a bulletin in arm B airs in B only, after the moment, to its audience's homes, with no repost", async () => {
  const town = governed(cafe());
  const { trial, plan, result } = await branch(town, 7 * 60 + 5, 60, { kind: "message", text: "Brewed Awakening pours free espresso until 08:00.", sender: "City newsroom", after: 10, minutes: 5 });
  assert.equal(result.refused, undefined);
  assert.ok(trial.comparison.sameHistory, "the bulletin changes nothing before the moment");
  const kinds = (events: typeof trial.transmissions.b) => [...new Set(events.map((e) => e.kind))].sort();
  assert.deepEqual(trial.transmissions.a, [], "arm A airs no bulletin");
  assert.ok(kinds(trial.transmissions.b).includes("transmission.origin"), "arm B airs it");
  const origin = trial.transmissions.b.find((e) => e.kind === "transmission.origin")!;
  const tickOf = (e: (typeof trial.transmissions.b)[number]) => Number(e.payload["tick"]);
  assert.ok(tickOf(origin) > plan.at, "it airs after the moment, at its delay");
  assert.ok(trial.transmissions.b.every((e) => tickOf(e) < plan.at + trial.comparison.coverage.shared), "only events inside the matched window");
  const audience = origin.payload.value as { audience?: string[] };
  const of = (kind: string) => trial.transmissions.b.filter((e) => e.kind === "transmission." + kind).map((e) => e.actor).sort();
  assert.ok(audience.audience && audience.audience.length > 0, "the bulletin names who it airs to");
  assert.deepEqual(of("delivered"), [...audience.audience].sort(), "delivered to every home in its audience");
  assert.ok(of("received").every((who) => audience.audience!.includes(who!)), "received only by its audience, by presence at home");
  assert.deepEqual(of("shared"), [], "arms run no minds, so nobody reposts it");
  if (evidence) writeFileSync(evidence + "/cafe-bulletin.json", JSON.stringify({ plan, kinds: kinds(trial.transmissions.b), audience: audience.audience, received: of("received"),
    origin: tickOf(origin), identical: trial.comparison.identical }, null, 2));
}, 300_000);
