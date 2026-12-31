import { expect, it } from "vitest";
import { shopFixture } from "./society-shop-fixture.ts";
import { ownQuestion } from "./society-earlier-exchange.ts";

const sentence = "I was planning to go to the store after lunch and bring bread back for our neighbours.";
function walkers() {
  const { world, call, where, clock } = shopFixture();
  const frame = (distance?: number, whereLabel = "stairs") => {
    const set = (id: string, other: string) => {
      where[id] = { moving: true, to: "dia-market", nearby: distance === undefined ? [] : [{ id: other, where: whereLabel, distanceM: distance }] };
    };
    set("lucia", "rosa");
    set("rosa", "lucia");
  };
  frame(2);
  world.walkWith("lucia", "dia-market", ["rosa"]);
  world.walkWith("rosa", "dia-market", ["lucia"]);
  const start = clock.simTimeSec;
  const step = (seconds: number) => { clock.simTimeSec = start + seconds; world.clock(seconds); };
  return { frame, world, call, where, step, rosa: world.of("rosa"), lucia: world.of("lucia") };
}

it("a shared plan cannot override measured separation at the start of a line", async () => {
  const { frame, world, call } = walkers();
  frame();
  expect(world.passingNear("lucia")).toEqual([]);
  expect(await call("lucia", "say", { to: "Rosa", text: sentence })).toContain("on the move");
  expect(world.record.some(e => e.kind === "say" || e.kind === "heard")).toBe(false);
});

it.each([undefined, 5.4])("cuts the line on separation (%s metres) and never restores its ending", distance => {
  const { frame, world, step, rosa } = walkers();
  const notes: string[] = [];
  const { heardDetails } = world.speak("lucia", sentence, "normal", "rosa");
  world.speech.dialogue("lucia", sentence, heardDetails, (id, text) => { if (id === "rosa") notes.push(text); });
  step(1);
  expect(rosa.heard).toHaveLength(0);
  frame(distance);
  step(2);
  expect(rosa.heard).toMatchObject([{ band: "partial", text: expect.stringMatching(/^I was .* \.\.\.$/u) }]);
  expect(world.record.find(e => e.kind === "heard")?.interrupted).toBe(true);
  frame(1);
  step(12);
  expect(rosa.heard).toHaveLength(1);
  expect(notes).toHaveLength(1);
  expect(notes.join(" ")).not.toContain("neighbours");
});

it("keeps addressing and clear words when companions change spaces within reach", () => {
  const { world, frame, step, rosa, lucia } = walkers();
  world.speak("lucia", "Where did you leave the shopping list?", "normal", "rosa");
  frame(3.2, "street");
  step(1);
  step(6);
  expect(rosa.heard).toMatchObject([{ band: "clear" }]);
  expect(lucia.said.at(-1)?.addressed).toBe("Rosa Paz");
  world.speak("rosa", "By the door.", "normal", "lucia");
  step(10);
  expect(lucia.heard).toMatchObject([{ band: "clear" }]);
  // Different locations prevent assuming the question prompted this answer.
  expect(ownQuestion(world, "lucia", { ...lucia.heard[0]!, read: true })).toBeUndefined();
  world.speak("lucia", "Which door?", "normal", "rosa");
  step(12);
  world.speak("rosa", "The back one.", "normal", "lucia");
  step(16);
  expect(ownQuestion(world, "lucia", { ...lucia.heard.at(-1)!, read: true })?.text).toBe("Which door?");
});

it("measures each listener separately without calling everyone in a walking group", () => {
  const { world, where, step, rosa } = walkers();
  const moving = { moving: true, to: "dia-market" };
  const nico = { id: "nico", relation: "together" as const, where: "street", distanceM: 2 };
  where.nico = { ...moving, nearby: [{ ...nico, id: "lucia" }] };
  where.lucia = { ...moving, nearby: [nico, { ...nico, id: "rosa" }] };
  world.speak("lucia", sentence, "normal", "rosa");
  where.lucia.nearby = [nico];
  step(2);
  step(8);
  expect(rosa.heard).toMatchObject([{ band: "partial", called: true }]);
  expect(world.of("nico").heard).toMatchObject([{ band: "clear", called: false, text: sentence }]);
});

it("uses current progress before settlement when there is no live map", () => {
  const { world, where, step, rosa } = walkers();
  where.lucia = { moving: true, from: "block", to: "dia-market", progress: 0.35 };
  where.rosa = { ...where.lucia };
  world.settle(new Map());
  world.speak("lucia", sentence, "normal", "rosa");
  where.rosa.progress = 0.7;
  step(1);
  expect(rosa.heard).toMatchObject([{ band: "partial" }]);
  expect(world.passingNear("lucia")).toEqual([]);
});

it("never fills in an initially masked line when people approach or step out of range", () => {
  for (const leave of [false, true]) {
    const { world, step, frame, rosa } = walkers();
    frame(6);
    const original = world.speak("lucia", sentence, "normal", "rosa").heardDetails[0];
    expect(original?.band).toBe("partial");
    frame(leave ? undefined : 1);
    step(1);
    step(10);
    expect(rosa.heard).toHaveLength(1);
    expect(rosa.heard[0]?.band).toBe(leave ? "gist" : "partial");
    if (leave) expect(rosa.heard[0]?.text).not.toContain("store");
    else expect(rosa.heard[0]?.text).toBe(original?.text);
  }
});

it("cuts speech at a doorway even if an older proximity list still contains both names", () => {
  const { world, where, step, rosa } = walkers();
  world.speak("lucia", sentence, "normal", "rosa");
  where.rosa = { moving: false, place: "dia-market" };
  step(1);
  step(10);
  expect(rosa.heard).toMatchObject([{ band: "partial" }]);
  expect(rosa.heard[0]?.text).not.toContain("neighbours");
});

it("keeps the observed lead when the two walkers agreed to leave together", () => {
  const { where, world } = walkers();
  const ahead = { id: "rosa", where: "street", relation: "ahead" as const, distanceM: 5 };
  where["lucia"] = { moving: true, to: "dia-market", nearby: [ahead] };
  expect(world.passingNear("lucia")).toEqual([ahead]);
  const unclassified = { id: "rosa", where: "street", distanceM: 5 };
  where["lucia"] = { moving: true, to: "dia-market", nearby: [unclassified] };
  expect(world.passingNear("lucia")).toEqual([unclassified]);
});

it("distinguishes a nearby listener from a named listener even if they walk side by side", () => {
  const { world, where, step, rosa } = walkers();
  world.speak("lucia", "I left the list at home.", "normal");
  step(8);
  expect(rosa.heard.at(-1)).toMatchObject({ band: "clear", called: false });
  const entry = { relation: "together" as const, where: "street", distanceM: 1 };
  where.lucia = { moving: true, to: "dia-market", nearby: ["nico", "rosa"].map(id => ({ ...entry, id })) };
  for (const id of ["nico", "rosa"]) where[id] = { moving: true, to: "dia-market", nearby: [{ ...entry, id: "lucia" }] };
  world.speak("lucia", "Rosa, where is the list?", "normal");
  step(16);
  expect(rosa.heard.at(-1)).toMatchObject({ band: "clear", called: true });
  expect(world.of("nico").heard.at(-1)).toMatchObject({ band: "clear", called: false });
  world.speak("lucia", "Hello, Nico and Rosa!", "normal", "nico");
  step(22);
  for (const id of ["nico", "rosa"]) expect(world.of(id).heard.at(-1)).toMatchObject({ band: "clear", called: true });
});

it("does not turn a name beyond a departing walker's last word into a call", () => {
  const { world, frame, step, rosa } = walkers();
  world.speak("lucia", "I was thinking about the lunch we planned for our neighbours, Rosa?", "normal");
  frame();
  step(1);
  expect(rosa.heard.at(-1)).toMatchObject({ band: "partial", called: false });
  expect(rosa.heard.at(-1)?.text).not.toContain("Rosa");
});

it("can hear an unnamed question without being singled out as a passerby", () => {
  const { world, step, where, rosa } = walkers();
  where.lucia = { moving: true, to: "dia-market", nearby: [{ id: "rosa", where: "street", relation: "passing", distanceM: 1 }] };
  world.speak("lucia", "Did you bring the list?", "normal");
  step(6);
  expect(rosa.heard.at(-1)).toMatchObject({ called: false, band: "clear" });
});

it("lets a walking conversation lapse and keeps an unfinished question from starting one", () => {
  const { world, step, where, rosa, lucia } = walkers();
  for (const [id, other] of [["lucia", "rosa"], ["rosa", "lucia"]] as const) {
    where[id] = { moving: true, to: "dia-market", nearby: [{ id: other, where: "street", relation: "together", distanceM: 1 }] };
  }
  world.speak("lucia", "Did you bring the list?", "normal");
  world.speak("rosa", "I'll check the door.", "normal");
  step(6);
  expect(rosa.heard.at(-1)).toMatchObject({ called: true });
  expect(lucia.heard.at(-1)).toMatchObject({ called: false });
  step(50);
  world.speak("rosa", "I left the lights on.", "normal");
  step(57);
  expect(lucia.heard.at(-1)).toMatchObject({ called: false });
});

it("keeps a quoted question and an indirect report as ambient speech", () => {
  const { world, step, where, rosa } = walkers();
  where.lucia = { moving: true, to: "dia-market", nearby: [{ id: "rosa", where: "street", relation: "behind", distanceM: 1 }] };
  world.speak("lucia", "He said “Did you see Rosa?”", "normal");
  step(5);
  expect(rosa.heard.at(-1)).toMatchObject({ called: false, band: "clear" });
  world.speak("lucia", "I was with you. Where is my wallet?", "normal");
  step(11);
  expect(rosa.heard.at(-1)).toMatchObject({ called: false });
});
