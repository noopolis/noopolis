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
