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

function shortAction(ctx: ReturnType<typeof home>, kind: string, additional?: string, utterance = "My cup is on the table.") {
  const { world, me, autonomy, view } = ctx;
  const agent = "lucia", prior = world.record.length;
  const effect = (what: string) => {
    world.log(what, { agent, ...(what === "bank" ? { to: "person", party: "diego", sum: 10 } : {}) });
    const verb = what === "hand" || what === "leave-item" ? "hand" : what === "take" ? "take" : "use";
    world.log("verb", { agent, verb, ok: true });
  };
  effect(kind);
  if (additional) effect(additional);
  world.speak(agent, utterance, "normal");
  world.log("verb", { agent, verb: "say", ok: true });
  autonomy.recordTurn(agent, view.simTimeSec ?? 0, world.record.slice(prior).filter(e => e.agent === agent));
  return me.said.at(-1)?.untilSec ?? 0;
}

it("lets an idle resident consider the next step after finishing a quick action and speaking", () => {
  for (const action of ["balance", "hand", "leave-item", "take", "bank"]) {
    const ctx = home();
    const last = shortAction(ctx, action);
    expect(ctx.ready(last + 10)).toBeUndefined();
    expect(ctx.ready(last + 21)?.source, action).toBe("pause");
    const again = shortAction(ctx, action);
    expect(ctx.ready(again + 45), action).toBeUndefined();
    expect(ctx.ready(again + 460)?.source, action).toBe("routine");
  }
});

it("allows a lookup and transfer after a conversation but never chains repeated decisions", () => {
  const ctx = home();
  const spoken = ctx.turn("say");
  expect(ctx.ready(spoken + 21)?.source).toBe("pause");
  const final = shortAction(ctx, "balance", "bank", "I'll go take a look.");
  expect(ctx.ready(final + 21)?.source).toBe("pause");
  ctx.turn("say");
  expect(ctx.ready(final + 60)).toBeUndefined();
});

it("does not schedule a pause during work, a wait, a journey or an unfinished exchange", () => {
  for (const kind of ["used", "go", "leave", "spot", "wait", "phone-draft", "dress", "board"]) {
    const ctx = home();
    shortAction(ctx, "balance", kind);
    expect(ctx.ready(40)?.source, kind).not.toBe("pause");
  }
  const ctx = home();
  ctx.autonomy.startTask("lucia", "cook", 90);
  shortAction(ctx, "balance");
  expect(ctx.ready(40)?.source).not.toBe("pause");
});
