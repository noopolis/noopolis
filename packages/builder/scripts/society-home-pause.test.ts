import { expect, it } from "vitest";
import { wakeParts } from "@noopolis/model";
import { sensedSituation } from "./society-turn-evidence.ts";
import { setup } from "./society-autonomy-fixture.ts";

function home() {
  const ctx = setup();
  const { where, world, autonomy, view } = ctx;
  for (const peer of ["diego", "alma"]) where[peer] = { place: "shop", moving: false };
  const id = "lucia", me = world.of(id);
  me.spot = "kitchen";
  view.simTimeSec = 0;
  const turn = (kind: string, heard = false, goal?: string, more?: string) => {
    const prior = world.record.length;
    if (kind === "say") world.speak(id, "I'll go look for it.", "normal");
    else world.log(kind, { agent: id, for: goal });
    if (more) world.log(more, { agent: id });
    autonomy.recordTurn(id, view.simTimeSec ?? 0, world.record.slice(prior).filter(e => e.agent === id), goal, heard);
    return me.said.at(-1)?.untilSec ?? 0;
  };
  const ready = (n: number) => {
    view.simTimeSec = n;
    return autonomy.selectWakes(n, new Set()).some(a => a.id === id) ? autonomy.wakeTiming(id, n) : undefined;
  };
  return { ...ctx, turn, ready, me };
}

it("gives the idle speaker one decision after finishing and prevents a self-sustaining speech loop", () => {
  const { ready, turn, where } = home();
  const end = turn("say");
  expect(end).toBeGreaterThan(0);
  let tick = end;
  while (tick <= end + 20 && !ready(tick)) tick++;
  expect(tick - end).toBeGreaterThanOrEqual(12);
  expect(tick - end).toBeLessThanOrEqual(20);
  expect(where.lucia?.place).toBe("flat");
  turn("say");
  expect(ready(tick + 45)).toBeUndefined();
  expect(ready(tick + 460)?.source).toBe("routine");
  turn("say");
  expect(ready(tick + 490)?.source).toBe("pause");
});

it("allows silent listeners time to think without retrying an ordinary quiet decision", () => {
  const { ready, turn } = home();
  turn("wait", true);
  expect(ready(21)?.source).toBe("pause");
  turn("wait", true);
  expect(ready(44)).toBeUndefined();
  const other = home();
  other.turn("wait");
  expect(other.ready(50)).toBeUndefined();
});

it("gives an earlier interruption priority, and an explicit choice replaces the pending pause", () => {
  const { ready, turn, autonomy } = home();
  const end = turn("say");
  autonomy.wake("lucia", "emergency", 0);
  expect(ready(end + 6)?.source).toBe("signal");
  turn("wait", true, "Diego");
  expect(ready(end + 65)).toBeUndefined();
});

it("leaves work, travel, explicit waits and combined action turns alone", () => {
  for (const kind of ["used", "dress", "balance", "go", "hand", "take", "leave", "spot", "phone-draft", "post", "wait",
    "clock", "outside", "stop", "walk", "goal", "task"]) {
    const { ready, turn, me, world, autonomy } = home();
    if (kind === "clock") me.clockWait = { signaled: false, time: "08:30", minute: 510 };
    if (kind === "outside") me.outside = true;
    if (kind === "stop") me.stopWait = { vehicle: "car", line: "train", name: "Park" };
    if (kind === "walk") world.roomWalks.set("lucia", 0);
    if (kind === "task") autonomy.startTask("lucia", "cook", 120);
    if (kind === "goal") turn("wait", true, "Diego");
    else turn("say", false, undefined, ["clock", "outside", "stop", "walk", "task"].includes(kind) ? undefined : kind);
    expect(ready(45)?.source, kind).not.toBe("pause");
  }
});

it("does not treat a balance check followed by speech as an idle conversation", () => {
  const { world, ready, autonomy } = home();
  const agent = "lucia", before = world.record.length;
  world.log("balance", { agent });
  world.log("verb", { agent, verb: "use", ok: true });
  world.speak(agent, "I should make some tea.", "normal");
  world.log("verb", { agent, verb: "say", ok: true });
  autonomy.recordTurn(agent, 0, world.record.slice(before).filter(e => e.agent === agent), undefined, false);
  expect(ready(45)?.source).not.toBe("pause");
});

it("delivers the same private cue to both stages and omits it when someone is talking", () => {
  const { world, view, agents } = setup();
  const actor = agents.find(a => a.id === "lucia");
  if (!actor) throw Error("Missing actor");
  view.simTimeSec = 0;
  const moment = "A moment to yourself.";
  const check = (pause: boolean, expected: boolean) => {
    const parts = wakeParts(world.wakeInput(actor.id, { posts: [], messages: 0, reach: [] }));
    const { situation } = sensedSituation(parts, world, actor, view, pause);
    expect(situation.includes(moment)).toBe(expected);
    expect(parts.news.some(n => n.includes(moment))).toBe(expected);
  };
  check(false, false);
  check(true, true);
  world.speak("diego", "Are we still going for a walk?", "normal");
  view.simTimeSec = 1;
  world.clock(1);
  check(true, false);
  view.simTimeSec = 20;
  world.speech.advance();
  check(true, false);
});
