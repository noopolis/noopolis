import {homePace,homeDistance,homeDuration} from "./society-indoor-walk.ts";
import { expect, test } from "vitest";
import { mind, setup } from "./society-autonomy-fixture.ts";
import { walkingSecondsLeft } from "./society-home-rooms.ts";
import { verbTools, type VerbOptions } from "./society-verbs.ts";

/** Lucía is in the bathroom. Diego and Alma are in the kitchen. */
function home(legacy=true) {
  const { agents, world, view, where } = setup(), shut: string[] = [];
  let now = 28800;
  const pass = (seconds: number) => { for (let i = 0; i < seconds; i++) { now++; Object.assign(view, { simTimeSec: now, tick: now }); world.clock(now); } };
  pass(1);
  for (const { id } of agents) world.of(id).spot = id === "lucia" ? "bathroom" : "kitchen";
  const go = async (id: string, to: string) => {
    const tools = verbTools({ mind, world, ...(!legacy && {personalChoice:{version:"personal-v30"}}), networks: [], transport: { send: async () => {}, roomMessages: async () => ({ messages: [] }) }, phoneRoom: () => "",
      goPlace() {}, board() {}, leave() {}, acted() {}, said() {}, wake() {}, onDoorShut: (who: string, why: string) => shut.push(who + " " + why) } as unknown as VerbOptions, id);
    const { content } = await tools.find(t => t.name === "go")!.execute("c", { to });
    return content.map(p => p.text ?? "").join("");
  };
  return { world, where, pass, go, shut, at: (id: string) => world.roomOf(id) };
}

test("a shut bathroom door is found only at the door", async () => {
  const { world, pass, go, shut, at } = home();
  expect(await go("diego", "bathroom")).not.toMatch(/shut|inside|Luc/);
  expect(walkingSecondsLeft(world, "diego")).toBe(10);
  pass(9);
  expect(shut).toEqual([]);
  expect(await go("diego", "bedroom")).toContain("still walking to the bathroom");
  pass(1);
  expect(shut).toEqual(["diego go: The bathroom door is shut. Someone is inside. You can wait for the bathroom."]);
  expect(at("diego")).toBe("kitchen");
  expect(world.record.filter(e => e.kind === "door")).toMatchObject([{ agent: "diego", room: "bathroom", ok: false }]);
  expect(walkingSecondsLeft(world, "diego")).toBe(0);
});

test("a door that opens during the walk lets in the first one on the way, not the last one to set out", async () => {
  const { world, pass, go, shut, at } = home();
  await go("diego", "bathroom");
  pass(3);
  await go("lucia", "bedroom");
  pass(1);
  // The room is empty now, but Diego is closer to it.
  await go("alma", "bathroom");
  pass(6);
  expect(at("diego")).toBe("bathroom");
  expect(world.of("diego").notes).toEqual(["You walk into the bathroom. Nobody else is in here."]);
  expect(walkingSecondsLeft(world, "diego")).toBe(0);
  expect(shut).toEqual([]);
  pass(4);
  expect(at("alma")).toBe("kitchen");
  expect(shut).toHaveLength(1);
});

test.each(["leaves home", "falls asleep"])("somebody who %s on the way never reaches the door", async how => {
  const { world, where, pass, go, shut } = home();
  await go("diego", "bathroom");
  pass(2);
  where.diego = how === "leaves home" ? { place: "shop", moving: false } : { place: "flat", moving: false, sleeping: true };
  pass(10);
  expect(shut).toEqual([]);
  expect(world.record.some(e => e.kind === "door")).toBe(false);
});

test("room times depend on floor and personal pace, old rules still use ten seconds",async()=>{
  const length=homeDistance("living room","kitchen",false);
  expect(homeDistance("kitchen","living room",true)).toBeLessThan(length);
  expect(homeDistance("bedroom","kitchen",false)).toBeGreaterThan(length);
  expect(homeDuration(true,length,1.4)).toBeLessThan(homeDuration(true,length,.7));
  expect(homeDuration(false,length,.7)).toBe(10);
  expect(homePace("test","a",30)).not.toBe(homePace("test","b",30));
  const {world,go,pass}=home(false);
  await go("diego","bedroom");
  const seconds=walkingSecondsLeft(world,"diego");
  expect(seconds).toBe(homeDuration(true,homeDistance("kitchen","bedroom",false),world.walkMps("diego")));
  expect(world.record.findLast(e=>e.kind==="spot" && e.agent==="diego")).toMatchObject({durationSec:seconds,walkSec:seconds});
  pass(seconds-1);
  expect(walkingSecondsLeft(world,"diego")).toBe(1);
  pass(1);
  expect(walkingSecondsLeft(world,"diego")).toBe(0);
});
test("the duration of an approached door is the duration on entry",async()=>{
  const {world,go,pass,at}=home(false);
  await go("diego","bathroom");
  const seconds=walkingSecondsLeft(world,"diego");
  expect(world.record.some(e=>e.kind==="approach" && e.walkSec===seconds)).toBe(true);
  await go("lucia","bedroom");
  pass(seconds-1);
  expect(at("diego")).toBe("kitchen");
  pass(1);
  expect(at("diego")).toBe("bathroom");
  expect(world.record.findLast(e=>e.kind==="spot" && e.agent==="diego")?.walkSec).toBe(seconds);
});
