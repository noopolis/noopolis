import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { setup, mind } from "./society-autonomy-fixture.ts";
import { observeTaskEnd } from "./society-tasks.ts";
import { verbTools } from "./society-verbs.ts";
import { useThing } from "./society-use.ts";

function sample() {
  const log: string[] = [];
  const { world, view, autonomy } = setup();
  const me = world.of("lucia");
  me.spot = "kitchen";
  me.items = [{ label: "cup of mate", count: 2, use: "drink", kind: "goods", id: "tea" }];
  const onsets: string[] = [], caffeine: string[] = [];
  const time = (seconds: number) => { view.tick = view.simTimeSec = seconds; view.simSecondsPerTick = 1; };
  time(0);
  const drink = verbTools({
    mind, world, transport: { roomMessages: async () => ({ messages: [] }), send: async () => {} },
    networks: [], phoneRoom: (a, b) => a + b, goPlace: () => {}, board: () => {}, leave: () => {},
    acted: (_id, text) => { log.push(text); }, said: () => {}, wake: () => {}, onCaffeine: id => caffeine.push(id),
    onUse: (_a, thing, action) => { onsets.push(action + " " + thing); },
    onHomeAction: task => autonomy.startTask(task.agent, task.action, task.durationSec, 0, task),
  }, "lucia").find(t => t.name === "use");
  if (!drink) throw Error("Missing use tool");
  const sip = async () => (await drink.execute("d", { thing: "mate", action: "drink" })).content.map(p => p.text ?? "").join("");
  return { world, me, autonomy, sip, time, onsets, caffeine, log };
}

it("gives an idle drinker a brief visible activity with one serving committed on the first sip", async () => {
  const { world, me, autonomy, time, onsets, caffeine, sip, log } = sample();
  expect(await sip()).toContain("take a drink from the cup of mate");
  expect(log).toEqual(["drinks the cup of mate"]);
  const task = autonomy.tasks.current("lucia");
  if (!task) throw Error("Expected an episode");
  expect(task.durationSec).toBeGreaterThanOrEqual(4);
  expect(task.durationSec).toBeLessThanOrEqual(7);
  expect(world.workInSight("diego").entries).toContainEqual(expect.objectContaining({ taskId: task.taskId }));
  expect(await sip()).toContain("already taking a drink");
  expect(me.items[0]?.count).toBe(1);
  time(task.durationSec - 1);
  autonomy.advanceTasks();
  expect(autonomy.tasks.current("lucia")).toBe(task);
  time(task.durationSec);
  autonomy.advanceTasks();
  expect(autonomy.tasks.current("lucia")).toBeUndefined();
  expect(autonomy.selectWakes(task.durationSec, new Set()).map(x => x.id)).toContain("lucia");
  observeTaskEnd(world, () => {}, () => {}, () => onsets.push("again"), () => {}, () => "")(task, "completed", "finished");
  expect(caffeine).toEqual(["lucia"]);
  expect(onsets).toEqual(["drink cup of mate"]);
  const trace = buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: 1, durationSec: 20 });
  expect(trace.tasks?.map(t => [t.label, t.kind])).toEqual([["drink cup of mate", "start"], ["drink cup of mate", "completed"]]);
  expect(auditBehavior(trace).activity.errors).toEqual([]);
});

it("does not undo a sip on interruption, or cancel a meal when taking a drink alongside it", async () => {
  const { autonomy, sip, me, time, onsets } = sample();
  await sip();
  time(2);
  autonomy.tasks.interrupt("lucia", "left the kitchen");
  expect(me.items[0]?.count).toBe(1);
  autonomy.startTask("lucia", "eat", 300, 2, { place: "flat", room: "kitchen", prop: "table", taskId: "x" });
  await sip();
  expect(autonomy.tasks.current("lucia")?.taskId).toBe("x");
  expect(me.items).toEqual([]);
  expect(onsets).toHaveLength(2);
});

it("describes the portion from a thermos instead of eating the container", () => {
  const { world, me, log } = sample();
  me.items = [{ label: "mate thermos", count: 3, use: "drink", kind: "goods", id: "e" }];
  expect(useThing(world, "lucia", "mate thermos", "drink", (_id, text) => { log.push(text); })).toBe("You take a drink from the mate thermos.");
  expect(log).toEqual(["drinks from the mate thermos"]);
  expect(me.items[0]?.count).toBe(2);
});

it("a cup lasts across work and stays on its surface, with one serving and one dose",()=>{
  const {world,me,autonomy,time,caffeine}=sample();
  const sip=()=>useThing(world,"lucia","cup of mate","drink",()=>{},{
    sessionLength:{action:"drink",durationSec:5,elapsedSec:0,sips:3},onCaffeine:id=>caffeine.push(id),
  });
  time(0); sip();
  expect(me.openCup?.left).toBe(2);
  me.spot="living room";time(30);
  expect(sip()).toContain("cannot reach");
  me.spot="kitchen";
  autonomy.startTask("lucia","eat",300,30,{place:"flat",room:"kitchen",prop:"table",taskId:"meal"});
  time(90);sip();time(180);sip();
  expect(me.openCup).toBeUndefined();
  expect(me.items[0]?.count).toBe(1);
  expect(caffeine).toEqual(["lucia"]);
  expect(world.record.filter(e=>e.sipIndex).map(e=>[e.sipsLeft,e.alongside])).toEqual([[2,undefined],[1,"meal"],[0,"meal"]]);
  expect(world.activeTasks.get("lucia")?.taskId).toBe("meal");
});

it("the menu includes only the unfinished cup that is within reach",()=>{
  const {world,me,time}=sample();
  me.items=[];
  me.openCup={id:"cup",label:"cup of tea",place:"flat",zone:"kitchen",total:3,left:2,at:0};
  const menu=()=>world.targets("lucia").dependent?.["use.action"]?.options["cup of tea"];
  expect(menu()).toBeUndefined();
  time(30);
  expect(menu()).toEqual(["drink"]);
  me.spot="living room";
  expect(menu()).toBeUndefined();
  me.spot="kitchen";
  world.activeTasks.set("lucia",{agent:"lucia",action:"drink",prop:"cup of tea",room:"kitchen",place:"flat",taskId:"d",startedSec:28,durationSec:7});
  expect(menu()).toBeUndefined();
});
