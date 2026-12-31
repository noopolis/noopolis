import assert from "node:assert/strict";
import { test } from "vitest";
import { decisionReceipt } from "./society-turn-evidence.ts";
import { talkFromRecord } from "./society-history.ts";
import type { WorldEntry } from "./society-world.ts";

const at = (time: string, kind: string, fields: Record<string, unknown>): WorldEntry => ({ minute: 0, tick: 0, time, kind, ...fields });
test("a late delivery stays with its draft and a refusal remains visible alongside a success", () => {
  const previous = at("09:00", "phone", { composed: true, text: "private draft" });
  const refused = at("09:00", "verb", { verb: "take", ok: false });
  const events = [
    refused, previous,
    at("09:00", "say", { text: "Morning!" }), at("09:00", "verb", { verb: "say", ok: true }),
    at("09:00", "used", { action: "close", thing: "window" }), at("09:00", "verb", { verb: "use", ok: true }),
  ];
  assert.deepEqual(decisionReceipt(events, "Done."), { choice: undefined, text: "action refused / speaks / close · window", outcome: "acted" });
  assert.deepEqual(decisionReceipt([previous], ""), { choice: undefined, text: "empty reply", outcome: "empty" });
  assert.deepEqual(decisionReceipt([refused], "Not yet."), { choice: undefined, text: "action refused", outcome: "refused" });
});

const record: WorldEntry[] = [
  at("09:00", "wake", { agent: "marie", beat: 4, text: "You are at the cafe. Jan is here." }),
  at("09:00", "say", { agent: "marie", line: "l1", place: "cafe", text: "Morning, Jan!" }),
  at("09:00", "heard", { agent: "jan", line: "l1", band: "full", text: "Morning, Jan!" }),
  at("09:00", "decided", { agent: "marie", beat: 4, text: "stays put" }),
  at("09:15", "say", { agent: "jan", line: "l2", place: "cafe", text: "Hi." }),
  at("09:15", "heard", { agent: "marie", line: "l2", band: "gist", text: "a greeting" }),
];

test("a line shows for its speaker and its listener, with direction, time and what the speaker saw", () => {
  const marie = talkFromRecord(record, "marie"), jan = talkFromRecord(record, "jan");
  assert.deepEqual(marie.messages[0], { from: "marie", text: "Morning, Jan!", room: "said:cafe", dir: "said", to: ["jan"], time: "09:00", why: "You are at the cafe. Jan is here." });
  assert.deepEqual(jan.messages[0], { from: "marie", text: "Morning, Jan!", room: "heard:cafe", dir: "heard", time: "09:00", why: "You are at the cafe. Jan is here." });
  assert.deepEqual(jan.contacts, ["marie"]);
  // A line said outside an AI turn carries no why, and a gist is marked as one.
  assert.deepEqual(marie.messages[1], { from: "jan", text: "(a greeting)", room: "heard:cafe", dir: "heard", time: "09:15", perception: "gist" });
});

test("an unrecognized voice supplies no identity, private prompt or new contact", () => {
  const talk = talkFromRecord([
    ...record.slice(0, 2),
    at("09:00", "heard", { agent: "pat", line: "l1", band: "partial", as: "someone", unidentified: true, text: "Morning…" }),
  ], "pat");
  assert.deepEqual(talk.messages, [{ from: "", text: "Morning…", room: "heard:cafe", dir: "heard", time: "09:00", perception: "partial" }]);
  assert.deepEqual(talk.contacts, []);
});

test("an AI turn becomes a decision with what the person saw, chose and said", () => {
  assert.deepEqual(talkFromRecord(record, "marie").decisions, [
    { beat: 4, time: "09:00", saw: "You are at the cafe. Jan is here.", chose: "stays put", said: ["Morning, Jan!"] },
  ]);
  assert.deepEqual(talkFromRecord(record, "jan").decisions, []);
});
