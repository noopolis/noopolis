// An issued bulletin reaches the TV and building chat forms with its own identity: the issue's id for the run, the tick
// that issued it and its issuer, and its genuine issue minute. Equal text never merges two issues, reopening or
// replaying names the same issue, cancelling one dispatch leaves the other, and hand-typed drafts and old saves keep
// working as before. Each case replays the real days of forecast-replay-test-support.ts.
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { emptySociety, type Society } from "@noopolis/model";
import { cancelTransmission, transmissionProblem, transmissionQueue } from "../../simulation/live/index.ts";
import { registryWorld } from "../../simulation/catalog/index.ts";
import { bulletinSeed, ForecastPanel } from "./ForecastPanel.tsx";
import { ForecastLog, skyNote } from "./forecast-log.ts";
import { bulletinText, forecastDay, type ForecastDay } from "./forecast-products.ts";
import { draftDispatch, draftTransmission, newDraft, sourceIssueOf, type Dispatch, type IssueSeed } from "./intervention-model.ts";
import { newsroomOf } from "./newsroom-model.ts";
import { DOY, FIVE_SECONDS, report, run, skyAt, START } from "./forecast-replay-test-support.ts";

const berlin = registryWorld("society/scene-clank-and-slop");
const room = newsroomOf(berlin) ?? assert.fail("Berlin has a newsroom");
// The run starts at 09:15, so its first bulletin is day 2's. Day 3 carries day 2's sky minute for minute, so both
// bulletins read the same weather.
const twin = (day: number, minute: number) => skyAt(Math.min(day, 1), minute).weather;
const twins = (): { days: ForecastDay[]; log: ForecastLog } => {
  const { log, seen } = run([[1, 700], [2, 700]], { tick: FIVE_SECONDS, project: berlin, tamper: twin });
  return { days: seen.map(report), log };
};
const seedOf = (day: ForecastDay): IssueSeed => bulletinSeed(day, room) ?? assert.fail("an issued bulletin");
const dispatch = (s: Society, seed: IssueSeed, channel: "tv" | "chat", now: number): Dispatch => {
  const made = draftDispatch(s, { ...newDraft(s, channel, now, seed), at: "19:00" }, now);
  return typeof made === "string" ? assert.fail(made) : made;
};

test("two bulletins with equal text are two issues with their own ids, ticks and dispatches", () => {
  const { days: [first, second] } = twins();
  assert.ok(first && second);
  assert.equal(bulletinText(first), bulletinText(second), "the twin days read the same bulletin");
  const [a, b] = [seedOf(first), seedOf(second)];
  assert.notEqual(a.issue.id, b.issue.id);
  assert.ok(b.issue.tick > a.issue.tick);
  assert.deepEqual([a.issue.issuer, a.sender], ["Weather office", room.name]);
  // Each carries its own genuine issue minute, the frame that reached 11:00 on its day.
  assert.deepEqual([a.issued, b.issued], [1440 + Math.floor(first.issued.modern ?? 0), 2880 + Math.floor(second.issued.modern ?? 0)]);
  const s = berlin, tvA = dispatch(s, a, "tv", a.issued + 30), tvB = dispatch(s, b, "tv", b.issued + 30), chatB = dispatch(s, b, "chat", b.issued + 30);
  assert.deepEqual(new Set([tvA.id, tvB.id, chatB.id]).size, 3, "every dispatch has its own id");
  assert.deepEqual([tvA.sourceIssue, tvB.sourceIssue, chatB.sourceIssue], [a.issue, b.issue, b.issue]);
  assert.deepEqual([tvA.text, tvA.sender, tvA.issued], [a.text, room.name, a.issued], "issued is the bulletin's own minute, not when it was scheduled");
  assert.equal(chatB.building, newDraft(s, "chat", 0).building);
});

test("reopening the newsroom, reloading the page and replaying frames name the same issue", () => {
  const { days: [, second], log } = twins();
  assert.ok(second);
  const id = second.issue.modern?.id;
  assert.ok(id);
  const panel = (): string => renderToStaticMarkup(createElement(ForecastPanel, { start: "news", project: berlin, log, close() {}, settings() {}, leave() {} }));
  assert.match(panel(), /Schedule on City TV/);
  assert.match(panel(), /Schedule in a building chat/);
  assert.equal(report(forecastDay(berlin, log, DOY)).issue.modern?.id, id, "reading again keeps the id");
  // A replay sends earlier frames again: the issue stands.
  for (let tick = 0; tick < 600; tick += 60) {
    const at = START + tick * FIVE_SECONDS, day = Math.floor(at / 1440), { weather, light } = skyAt(day, at % 1440);
    log.ingest(skyNote({ projectId: berlin.id, tick, moment: { day, minute: at % 1440 }, weather, light }) ?? assert.fail("note"));
  }
  assert.equal(report(forecastDay(berlin, log, DOY)).issue.modern?.id, id, "a replay never rewrites the issue");
  // A reload builds a fresh log from the same frames: the id is the run's, so it is the same.
  assert.equal(twins().days[1]?.issue.modern?.id, id);
});

test("cancelling one dispatch of an issue leaves the other, and a saved dispatch keeps its issue", () => {
  const { days: [, second] } = twins();
  const seed = seedOf(second ?? assert.fail("day 2")), now = seed.issued + 30;
  const tv = dispatch(berlin, seed, "tv", now), chat = dispatch(berlin, seed, "chat", now);
  const left = cancelTransmission([tv, chat], tv.id);
  assert.deepEqual(left.map((t) => t.id), [chat.id]);
  assert.deepEqual(sourceIssueOf(left[0] ?? assert.fail("chat stays")), seed.issue);
  // The schedule takes the dispatch whole, or says it cannot keep the issue yet: never a bulletin without its identity.
  const scheduled = draftTransmission(berlin, { ...newDraft(berlin, "tv", now, seed), at: "19:00" }, now);
  if (transmissionProblem(tv)) assert.equal(scheduled, "This build's schedule cannot keep the bulletin's issue yet.");
  else assert.deepEqual(scheduled, tv);
});

test("hand-typed drafts and old saves carry no issue and schedule as before", () => {
  const s = emptySociety("Town");
  s.liveSession = { startMinute: 9 * 60 };
  const typed = draftTransmission(s, { ...newDraft(s, "tv", 600), text: "Clap", at: "19:00" }, 600);
  assert.deepEqual(typed, { id: "tv-1900", channel: "tv", at: "19:00", text: "Clap", sender: "City newsroom", minutes: 5, issued: 600 });
  const old = { id: "tv-1900", channel: "tv", at: "19:00", text: "Clap", sender: "City newsroom" } as const;
  s.liveSession = { ...s.liveSession, transmissions: [old] } as Society["liveSession"];
  const [saved] = transmissionQueue(s);
  assert.deepEqual(saved, old);
  assert.equal(sourceIssueOf(saved ?? assert.fail("old save reads")), undefined);
  assert.equal(new ForecastLog().day(0).bulletin, undefined);
});
