import assert from "node:assert/strict";
import { test } from "vitest";
import { emptySociety, type Society } from "@noopolis/model";
import type { SimEvent } from "../../simulation/live/index.ts";
import { dayLabel, draftDay, draftTransmission, newDraft, queueRows, rowSummary } from "./intervention-model.ts";

function town(): Society {
  const s = emptySociety("Town");
  s.liveSession = { startMinute: 9 * 60 };
  return s;
}
const ev = (kind: string, actor: string, minute: number, extra: Record<string, unknown> = {}): SimEvent =>
  ({ kind, actor, event_id: kind + ":" + actor, payload: { tick: minute, content: "Clap", value: { id: "tv-1900", channel: "tv", scheduledMinute: 1140, minute, ...extra } } });

test("a draft lands on today while its time is ahead, else tomorrow, with a unique id and the issue minute", () => {
  const s = town();
  assert.equal(newDraft(s, "tv", 9 * 60 + 15).at, "10:00");
  assert.deepEqual([draftDay("19:00", 600), draftDay("08:00", 600)], [0, 1]);
  assert.equal(draftTransmission(s, { ...newDraft(s, "tv", 600), text: "" }, 600), "Write the message first.");
  assert.equal(draftTransmission(s, { ...newDraft(s, "tv", 600), text: "Clap" }, undefined), "Start the session to schedule on its clock.");
  const tv = draftTransmission(s, { ...newDraft(s, "tv", 600), text: " Clap ", at: "19:00" }, 600);
  assert.deepEqual(tv, { id: "tv-1900", channel: "tv", at: "19:00", text: "Clap", sender: "City newsroom", minutes: 5, issued: 600 });
  s.liveSession = { ...s.liveSession, transmissions: [tv] } as Society["liveSession"];
  assert.equal((draftTransmission(s, { ...newDraft(s, "tv", 600), text: "Again", at: "19:00" }, 600) as { id: string }).id, "tv-1900-2");
  assert.equal((draftTransmission(s, { ...newDraft(s, "tv", 600), text: "Morning", at: "08:00" }, 600) as { id: string; day?: number }).day, 1);
  assert.equal(dayLabel({ ...s, liveSession: { date: "2020-10-14" } } as Society, 0), "14 October");
});

test("the queue reads each item's state from the run's ledger only", () => {
  const s = town();
  s.liveSession = { ...s.liveSession, transmissions: [{ id: "tv-1900", channel: "tv", at: "19:00", text: "Clap", sender: "City newsroom" }] } as Society["liveSession"];
  assert.equal(rowSummary(queueRows(s, "tv", [])[0]!), "Waiting · due 19:00");
  const events = [ev("transmission.origin", "City newsroom", 1140, { audience: ["a", "b"] }), ev("transmission.delivered", "a", 1140), ev("transmission.delivered", "b", 1140), ev("transmission.received", "a", 1140, { place: "home-a" })];
  const [row] = queueRows(s, "tv", events);
  assert.equal(row?.state, "sent");
  assert.equal(rowSummary(row!), "Sent 19:00 · 2 homes · 1 watched");
  assert.deepEqual(queueRows(s, "chat", events), []);
});
