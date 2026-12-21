import assert from "node:assert/strict";
import { test } from "vitest";
import { cancelTransmission, compileTransmissions, scheduleTransmission, transmissionProblem, transmissionQueue, type Transmission } from "./live-transmission-schedule.ts";

const tv: Transmission = { id: "evening-news", channel: "tv", at: "19:00", text: "At 20:00, clap for the medics.", sender: "City newsroom" };
const chat: Transmission = { id: "stairwell", channel: "chat", at: "18:30", building: "home-a", text: "Balconies at 20:00.", sender: "Residents' association" };

test("the queue keeps valid items earliest first, and add and cancel change only their own item", () => {
  const saved = { liveSession: { transmissions: [tv, { ...chat, at: "25:00" }, chat, { id: "x" }] } };
  assert.deepEqual(transmissionQueue(saved).map((t) => t.id), ["stairwell", "evening-news"]);
  assert.deepEqual(transmissionQueue({}), []);
  const moved = scheduleTransmission([tv, chat], { ...tv, at: "18:00" });
  assert.deepEqual(moved.map((t) => [t.id, t.at]), [["evening-news", "18:00"], ["stairwell", "18:30"]]);
  assert.deepEqual(cancelTransmission(moved, "evening-news"), [chat]);
  assert.throws(() => scheduleTransmission([], { ...tv, channel: "chat" }), /building chat/);
  assert.match(transmissionProblem({ ...tv, extra: 1 }) ?? "", /unknown/);
});

test("placing the queue on the clock gives due ticks and audiences from the residents' homes", () => {
  const homes = new Map([["a1", "home-a"], ["b1", "home-b"], ["a2", "home-a"]]);
  const [first, second] = compileTransmissions([chat, { ...tv, minutes: 3 }], homes, { startMinute: 18 * 60, minutesPerTick: 2 });
  assert.deepEqual([first!.tick, first!.until, first!.audience.map((a) => a.person)], [15, 16, ["a1", "a2"]]);
  assert.deepEqual([second!.tick, second!.until, second!.audience.length], [30, 32, 3]);
  assert.throws(() => compileTransmissions([tv], homes, { startMinute: 20 * 60, minutesPerTick: 1 }), /before the session starts/);
  assert.throws(() => compileTransmissions([{ ...chat, building: "home-z" }], homes, { startMinute: 0, minutesPerTick: 1 }), /building with residents/);
});

test("a source issue is kept through the saved queue and the compile, and a malformed one is refused", () => {
  const issue = { id: "bulletin-d0-t2400", tick: 2400, issuer: "Weather office" }, other = { ...issue, id: "bulletin-d1-t2400" };
  const rows = [{ ...tv, id: "tv-1900", sourceIssue: issue, issued: 1140 }, { ...chat, id: "chat-1900", at: "19:00", sourceIssue: issue },
    { ...tv, id: "tv-1900-2", sourceIssue: other }, tv];
  assert.deepEqual(rows.map((r) => transmissionProblem(r)), [undefined, undefined, undefined, undefined]);
  const reloaded = transmissionQueue({ liveSession: { transmissions: JSON.parse(JSON.stringify(rows)) } });
  assert.deepEqual(reloaded.map((t) => [t.id, t.sourceIssue?.id]), [["chat-1900", issue.id], ["evening-news", undefined], ["tv-1900", issue.id],
    ["tv-1900-2", other.id]]);
  assert.deepEqual(cancelTransmission(reloaded, "tv-1900").map((t) => t.sourceIssue?.id), [issue.id, undefined, other.id]);
  const homes = new Map([["a1", "home-a"], ["b1", "home-b"]]);
  const compiled = compileTransmissions(reloaded, homes, { startMinute: 18 * 60, minutesPerTick: 1 });
  assert.deepEqual(compiled.map((t) => [t.id, t.sourceIssue, t.issued]), [["chat-1900", issue, undefined], ["evening-news", undefined, undefined],
    ["tv-1900", issue, 1140], ["tv-1900-2", other, undefined]]);
  for (const bad of [{ ...issue, extra: 1 }, { ...issue, id: "Bulletin 1" }, { ...issue, tick: -1 }, { ...issue, tick: 1.5 }, { ...issue, issuer: " " },
    { id: issue.id, tick: issue.tick }, null, "bulletin-d0-t2400"])
    assert.equal(transmissionProblem({ ...tv, sourceIssue: bad }), "Name the source issue by id, tick and issuer.", JSON.stringify(bad));
  assert.equal(transmissionQueue({ liveSession: { transmissions: [{ ...tv, sourceIssue: { ...issue, extra: 1 } }] } }).length, 0);
});
