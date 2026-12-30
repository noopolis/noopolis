import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, clockTime, wakeParts } from "@noopolis/model";
import { setup } from "./society-autonomy-fixture.ts";
import { groundedSituation, logWake } from "./society-turn-evidence.ts";
import { recentExperience } from "./society-continuity.ts";

const question = "You said he was crying when he locked up. Is the bistro done?";
const answer = "Yeah. It's done for good.";
const cue = "Calling won't help. He was crying when he locked up.";

function incident(last = cue) {
  const { view, world, clock, agents } = setup();
  const lucia = agents.find(a => a.id === "lucia");
  if (!lucia) throw Error("Fixture missing");
  const step = (at: number) => {
    clock.minute = Math.floor(at / 60);
    Object.assign(view, { simTimeSec: at });
    world.speech.advance();
  };
  step(35432);
  world.speak("lucia", question, "normal", "diego");
  step(35439);
  world.speak("diego", answer, "normal", "lucia");
  step(38094);
  world.speak("diego", last, "normal", "lucia");
  step(39838);
  const me = world.of("lucia");
  const reply = me.heard.find(h => h.text === answer), recent = me.heard.find(h => h.text === last);
  if (!reply || !recent) throw Error("Both lines must have reached Lucía");
  reply.read = recent.read = true;
  const recall = () => recentExperience(world, "lucia", view.minute);
  return { world, view, lucia, step, recall, reply, recent, me };
}

it("keeps the earlier exchange in context when a newer direct quote brings it back", () => {
  const { world, view, lucia, recall } = incident();
  expect(recall()).toContain(cue);
  expect(recall()).toContain(question);
  expect(recall()).toContain(answer);
  const parts = wakeParts(world.wakeInput("lucia", { posts: [], messages: 0, reach: [] }));
  const situation = groundedSituation(parts, world, lucia, view);
  for (const text of [situation, parts.news.join(" ")]) {
    expect(text).toContain("09:50");
    expect(text).toContain("Diego Ruiz");
    expect(text.split(answer)).toHaveLength(2);
  }
});

it("never restores a masked, pending, unread or misattributed utterance", () => {
  for (const which of ["reply", "recent"] as const) {
    for (const change of [{ read: false }, { band: "partial" }, { called: false }, { speaker: "Alma Ruiz" }, { untilSec: 40000 }]) {
      const scene = incident();
      Object.assign(scene[which], change);
      expect(scene.recall()).not.toContain(answer);
    }
  }
});

it("avoids a distant response, one-word coincidences, old days and other people's questions", () => {
  expect(incident("I won't be crying about that.").recall()).not.toContain(answer);
  const { me, reply, step, recall } = incident();
  const at = reply.startedSec;
  if (at === undefined) throw Error("Missing time");
  reply.startedSec = at + 60;
  reply.untilSec = at + 64;
  expect(recall()).not.toContain(answer);
  reply.startedSec = at;
  reply.untilSec = at + 2;
  step(39838 + 86400);
  expect(recall()).not.toContain(answer);
  me.said.length = 0;
  step(39838);
  expect(recall()).not.toContain(answer);
});

it("shows the exchange on the actual next compact wakes and verifies all three original receipts", async () => {
  const { world, clock, view, agents, autonomy } = setup();
  const step = (at: number) => {
    clock.minute = Math.floor(at / 60);
    clock.time = clockTime(clock.minute);
    Object.assign(view, { tick: at - 35432, simTimeSec: at, simSecondsPerTick: 1 });
    world.speech.advance();
  };
  const decide = async (id: string) => {
    const actor = agents.find(a => a.id === id);
    if (!actor) throw Error("No actor");
    const parts = wakeParts(world.wakeInput(id, { posts: [], messages: 0, reach: [] }));
    groundedSituation(parts, world, actor, view);
    const heard = await autonomy.enrichWake(actor, parts, "", "");
    const text = autonomy.formatDeltaWake(actor, parts, "", true);
    logWake(world, id, view.tick ?? 0, text, heard, view);
    return text;
  };
  step(35432);
  world.speak("lucia", question, "normal", "diego");
  step(35439);
  await decide("diego");
  world.speak("diego", answer, "normal", "lucia");
  step(35442);
  await decide("lucia");
  step(38094);
  world.speak("diego", cue, "normal", "lucia");
  step(38098);
  const first = await decide("lucia");
  expect(first).toContain(cue);
  expect(first).toContain(answer);
  step(38107);
  expect(await decide("lucia")).toContain(answer);
  step(39838);
  expect(await decide("lucia")).toContain(answer);
  const audit = auditBehavior(buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: 1, durationSec: 4500 }));
  expect(audit.conversation.prompts).toMatchObject({ verified: 3, errors: [] });
  expect(audit.review.repeatedExchanges.returns).toMatchObject([{ prompts: 3, withBoth: 3, withAnswer: 3 }]);
});

function unansweredTopic(words = "Have they called from the bistro?") {
  const { world, view, clock, agents, autonomy } = setup();
  const spec = agents.find(a => a.id === "lucia");
  if (!spec) throw Error("Missing actor");
  const step = (tick: number) => {
    clock.minute = 480 + Math.floor(tick / 60);
    clock.time = clockTime(clock.minute);
    Object.assign(view, { tick, simTimeSec: 28800 + tick, simSecondsPerTick: 1 });
    world.speech.advance();
  };
  step(1);
  world.speak("lucia", words, "normal", "diego");
  step(6);
  world.speak("diego", "Still nothing. Not a word.", "normal", "lucia");
  step(9);
  const heard = world.of("lucia").heard.at(-1);
  const own = world.of("lucia").said.at(-1);
  if (!heard || !own) throw Error("Missing exchange");
  heard.read = true;
  logWake(world, "lucia", 9, "Diego Ruiz said: “" + heard.text + "”", [heard]);
  step(342);
  return { world, view, step, spec, heard, own, autonomy, recall: () => recentExperience(world, "lucia", view.minute) };
}

it("keeps a short, non-specific recalled answer next to its question, even without a repeated keyword", async () => {
  const { world, view, spec, own, heard, autonomy, recall } = unansweredTopic();
  const parts = wakeParts(world.wakeInput("lucia", { posts: [], messages: 0, reach: [] }));
  const situation = groundedSituation(parts, world, spec, view);
  await autonomy.enrichWake(spec, parts, "", "");
  for (const text of [recall(), situation, autonomy.formatDeltaWake(spec, parts, "", true)]) {
    expect(text).toContain("you asked Diego Ruiz “" + own.text + "”");
    expect(text).toContain("Diego Ruiz said to you “" + heard.text + "”");
    expect(text.split(own.text)).toHaveLength(2);
  }
  expect(recentExperience(world, "alma", view.minute)).not.toContain(own.text);
  const prior = unansweredTopic("Shall we go now? Let's walk.");
  expect(prior.recall().split(prior.own.text)).toHaveLength(2);
});

it("does not pair a stale, masked, misattributed or intervening line, or expose words from a previous session", () => {
  for (const edit of [
    ({ heard }) => { heard.read = false; },
    ({ heard }) => { heard.called = false; },
    ({ heard }) => { heard.speaker = "Another name"; },
    ({ heard }) => { heard.band = "partial"; },
    ({ heard }) => { heard.untilSec = 30000; },
    ({ own }) => { own.untilSec = 28700; },
    ({ own }) => { own.addressed = "Pat"; },
    ({ world }) => { world.log("session", {}); },
    ({ world }) => { const r = world.record.find(e => e.kind === "say"); if (r) r.to = "alma"; },
    ({ world }) => { const r = world.record.findLast(e => e.kind === "say"); if (r) r.to = "alma"; },
    ({ world }) => {
      const k = world.record.findLastIndex(e => e.kind === "say");
      world.record.splice(k, 0, { kind: "say", minute: 480, time: "08:00", tick: 5, agent: "diego", to: "lucia" });
    },
  ] satisfies ((s: ReturnType<typeof unansweredTopic>) => void)[]) {
    const x = unansweredTopic();
    edit(x);
    expect(x.recall(), String(edit)).not.toContain(x.own.text);
  }
});

it("pairs both selected topics without using up the second reminder or pinning a third one", async () => {
  const first = "Any word from the bistro?";
  const { world, view, step, spec, autonomy, recall } = unansweredTopic(first);
  const second = "Are those the spare keys?", third = "Should we close the curtains?";
  const exchange = (tick: number, ask: string, response: string) => {
    step(tick);
    world.speak("lucia", ask, "normal", "diego");
    step(tick + 6);
    world.speak("diego", response, "normal", "lucia");
    step(tick + 11);
    const heard = world.of("lucia").heard.at(-1);
    if (!heard || heard.text !== response) throw Error("Missing reply");
    heard.read = true;
    logWake(world, "lucia", tick + 11, "Diego Ruiz said: “" + response + "”", [heard]);
    step(tick + 120);
  };
  exchange(350, second, "No, those are mine.");
  const parts = wakeParts(world.wakeInput("lucia", { posts: [], messages: 0, reach: [] }));
  const situation = groundedSituation(parts, world, spec, view);
  await autonomy.enrichWake(spec, parts, "", "");
  for (const text of [recall(), situation, autonomy.formatDeltaWake(spec, parts, "", true)]) {
    for (const excerpt of [first, second, "Still nothing. Not a word.", "No, those are mine."])
      expect(text.split(excerpt)).toHaveLength(2);
    expect(text.match(/ said to you “/gu)).toHaveLength(2);
  }
  exchange(480, third, "Please leave them open.");
  expect(recall()).toContain(second);
  expect(recall()).toContain(third);
  expect(recall()).not.toContain(first);
  expect(recall()).not.toContain("Still nothing.");
});

function afterTrip(reply = "Yeah, both.") {
  const { world, view, agents, where, clock, autonomy } = setup();
  const spec = agents.find(s => s.id === "lucia");
  if (!spec) throw Error("Missing actor");
  const question = "Want me to grab flour while I'm out? Coffee too?";
  const step = (tick: number) => {
    clock.minute = 480 + Math.floor(tick / 60);
    clock.time = clockTime(clock.minute);
    Object.assign(view, { tick, simTimeSec: 28800 + tick, simSecondsPerTick: 1 });
    world.speech.advance();
  };
  step(5);
  world.speak("lucia", question, "normal", "diego");
  step(12);
  world.speak("diego", reply, "normal", "lucia");
  step(55);
  const heard = world.of("lucia").heard.at(-1);
  if (!heard) throw Error("Missing answer");
  heard.read = true;
  logWake(world, "lucia", 55, "Diego Ruiz said: “" + reply + "”", [heard]);
  where.lucia = { moving: false, place: "shop" };
  step(842);
  const recall = () => recentExperience(world, spec.id, view.minute);
  return { world, where, question, reply, heard, spec, view, recall, autonomy };
}

it("carries the context of an answer recalled from another place into the shop in both prompt formats", async () => {
  const { question, reply, world, view, recall, spec, autonomy } = afterTrip();
  const parts = wakeParts(world.wakeInput("lucia", { posts: [], messages: 0, reach: [] }));
  const situation = groundedSituation(parts, world, spec, view);
  await autonomy.enrichWake(spec, parts, "", "");
  const expected = "08:00 you asked Diego Ruiz “" + question + "” | 08:00 you heard Diego Ruiz at Vega Flat say “" + reply + "”";
  for (const text of [recall(), situation, autonomy.formatDeltaWake(spec, parts, "", true)]) expect(text).toContain(expected);
  expect(recentExperience(world, "nico", view.minute)).not.toContain(question);
  const both = afterTrip("Yes, please.");
  expect(both.recall().split(both.question)).toHaveLength(2);
  expect(both.recall().split(both.reply)).toHaveLength(2);
});

it("does not add an earlier question for an unread, indirect, incomplete or cross-session answer", () => {
  for (const mode of ["unread", "indirect", "partial", "reset", "different", "truncated"]) {
    const { question, heard, world, where, recall } = afterTrip(mode === "truncated" ? "A long sentence. ".repeat(7) : undefined);
    if (mode === "unread") heard.read = false;
    if (mode === "indirect") heard.called = false;
    if (mode === "partial") heard.band = "partial";
    if (mode === "reset") world.log("session", { session: 2 });
    if (mode === "different") heard.speaker = "A different person";
    if (mode === "truncated") where.lucia = { moving: false, place: "park" };
    expect(recall(), mode).not.toContain(question);
  }
});
