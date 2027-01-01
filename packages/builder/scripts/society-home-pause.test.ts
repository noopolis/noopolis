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

it("lets somebody who calls out listen for an answer, also away from home", () => {
  for (const [volume, source] of [["shout", "pause"], ["normal", undefined]] as const) {
    const { world, view, where, autonomy } = setup();
    where["nico"] = { place: "shop", moving: false };
    view.simTimeSec = 0;
    const prior = world.record.length;
    world.speak("nico", "A table outside please!", volume);
    autonomy.recordTurn("nico", 0, world.record.slice(prior).filter(e => e.agent === "nico"));
    // Others are in the same shop, so Nico can have to let them go first.
    let at = 1;
    while (at < 40 && !autonomy.wakeTiming("nico", at)) autonomy.selectWakes(view.simTimeSec = ++at, new Set());
    expect(autonomy.wakeTiming("nico", at)?.source, volume).toBe(source);
  }
});

it("shows a waiting person an item held out to them once, a few seconds later", () => {
  const { world, where, turn, ready, me } = home();
  where["diego"] = { place: "flat", moving: false };
  world.of("diego").spot = me.spot;
  const item = { id: "cash", kind: "money" as const, label: "cash", count: 4 };
  world.of("diego").items = [item];
  world.offers = [{ transferId: "t1", from: "diego", to: "lucia", item, minute: 480, place: "flat", spot: me.spot }];
  const wait = () => { me.waitingFor = "flat white"; turn("wait", false, "flat white"); };
  wait();
  expect(ready(4)).toBeUndefined();
  expect(ready(13)?.source).toBe("waiting");
  // The same hand does not ask twice. The next look is the end of the chosen wait.
  wait();
  expect(ready(40)).toBeUndefined();
});

it("lets a new passenger think of their stop once, and not somebody who walks to it or already waits for it", () => {
  for (const [name, stage, stop, wakes] of [["new", "riding", "", [true, false]], ["walker", "walking", "", [false, false]], ["decided", "riding", "Park", [false, false]]] as const) {
    const { where, view, autonomy, me } = home();
    where["lucia"] = { to: "shop", moving: true, riding: { line: "bus", vehicle: "bus/1", board: "s1", stage } };
    const chosen = (at: number) => {
      view.simTimeSec = at;
      return autonomy.selectWakes(at, new Set()).some(a => a.id === "lucia");
    };
    chosen(0);
    if (stop) me.stopWait = { vehicle: "bus/1", line: "bus", name: stop };
    expect(chosen(30), name).toBe(false);
    expect([chosen(51), chosen(400)], name).toEqual(wakes);
  }
});
