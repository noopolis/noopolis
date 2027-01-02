import { expect, test } from "vitest";
import { flat } from "./personal-flat-fixture.ts";
import { openWants } from "./personal-wants.ts";
import { moments } from "./personal-moments.ts";
import { kindOf, plainMoments } from "./personal-moment-words.ts";
import type { Option, Persona } from "./personal-types.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { World } from "./society-world.ts";

interface Body { place: string; spot?: string; room?: string; task?: { action: string; startedSec: number; durationSec: number }; heard: Record<string, unknown>[]; }
const names: Record<string, string> = { nico: "Nico Paz", vale: "Vale Sosa", rosa: "Rosa Gil", lucia: "Lucía Vega" };
/** A shop with one till and a flat with two rooms. Only what a person could see or hear there. */
function town(people: Record<string, Partial<Body>>) {
  let now = 100;
  const state = new Map(Object.entries(people).map(([id, b]) => [id, { place: "shop", heard: [], ...b } as Body]));
  const places: Record<string, unknown> = { shop: { id: "shop", kind: "shop", setup: { staff: ["nico"], spots: [], things: [], quiet: 1 } }, flat: { id: "flat", kind: "home", setup: { staff: [], quiet: 1 } },
    bar: { id: "bar", kind: "cafe", setup: { staff: ["rosa"], spots: [], quiet: 1, things: [{ at: "machine", actions: [{ who: "staff" }] }, { at: "counter", actions: [{ moves: { to: "place" } }] }] } },
    school: { id: "school", kind: "work", setup: { staff: ["rosa"], spots: [{ name: "desk" }], quiet: 1, things: [] } } }, record: Record<string, unknown>[] = [];
  const world = {
    record, currentTick: () => now, nameOf: (id: string) => names[id], handles: new Map([...state.keys()].map(id => [id, id])), sleeping: () => false, seconds: () => now,
    placeOf: (id: string) => places[state.get(id)!.place], zoneOf: (id: string) => state.get(id)!.room, roomOf: (id: string) => state.get(id)!.room,
    who: (name: string) => Object.keys(names).find(id => names[id] === name), of: (id: string) => ({ ...state.get(id), items: [] }), isStaff: (id: string, p: { setup: { staff: string[] } }) => p.setup.staff.includes(id),
    shopFloor: (p?: { id: string }) => p?.id === "shop" ? { baskets: new Map([["vale", [{ qty: 1, item: { label: "bread", price: 85 } }]]]), sections: [] } : undefined, state,
    activeTasks: { get: (id: string) => state.get(id)!.task, has: (id: string) => !!state.get(id)!.task }, inSight: (a: string, b: string) => state.get(a)!.place === state.get(b)!.place && state.get(a)!.room === state.get(b)!.room,
    earshot: (id: string) => ({ place: state.get(id)!.place, spot: state.get(id)!.spot, outside: false }), speech: { voices: () => [] }, roomWalks: new Map(), minute: () => 600,
  } as unknown as World;
  const at = (t: number) => { now = t; };
  const says = (who: string, to: string, text: string) => state.get(to)!.heard.push({ line: "l" + now, who: names[who], speaker: names[who], text, called: true, band: "clear", untilSec: now });
  return { world, state, record, at, says, now: () => now };
}
const nature = (sociability: number): Persona => ({ sociability, diligence: .6, openness: .5, habit: "drink", tastes: {} });
const spec = (id: string, home?: string) => ({ id, name: names[id], ...(home && { home }), ties: [] }) as unknown as AgentMindSpec;
function person(t: ReturnType<typeof town>, id: string, sociability = .7, homes: Record<string, string> = {}, home?: string) {
  const me = moments(spec(id, home), nature(sociability), () => .5, new Map(Object.entries(homes)));
  const choose = (more: { departing?: boolean; exits?: string[]; legal?: Option[] } = {}) => {
    const legal: Option[] = [...more.legal ?? []];
    me.notice(t.world, t.now());
    me.options({ world: t.world, now: t.now(), near: Object.keys(names).map(x => ({ id: x, warmth: .6, familiar: true, greeted: false })), needs: { hunger: 0, tiredness: 0, company: .5, duty: 0, curiosity: 0, comfort: 0 },
      room: t.state.get(id)!.room ?? "", exits: more.exits ?? [], departing: !!more.departing, busy: !!t.state.get(id)!.task, legal, add: o => legal.push(o), handle: who => "@" + who });
    return legal;
  };
  return { me, choose };
}
const sum = (o: Option | undefined) => (o?.talk ?? []).reduce((n, r) => n + r.points, 0);
const unload = (startedSec: number) => ({ action: "unload the basket", startedSec, durationSec: 20 });

test("strangers greet at the till, and the seller says the price, thanks after the payment and answers a goodbye", () => {
  const t = town({ nico: { spot: "checkout" }, vale: { spot: "checkout", task: unload(100) } }), nico = person(t, "nico"), heard: string[] = [];
  for (let s = 100; s < 140; s++) {
    t.at(s);
    if (s === 120) { delete t.state.get("vale")!.task; t.record.push({ kind: "bank", agent: "vale", party: "place:shop", from: "cash", tick: s }); }
    if (s === 126) t.says("vale", "nico", "Bye.");
    if (!nico.me.due(t.world, s)) continue;
    const o = nico.choose().filter(x => x.speech).sort((a, b) => sum(b) - sum(a))[0];
    if (!o) continue;
    nico.me.remember(o, s);
    heard.push(s + " " + o.speech!.fact);
  }
  expect(heard.map(h => h.split(" ")[1])).toEqual(["till.greet", "till.total", "till.thanks", "till.bye.back"]);
  expect(Number(heard[1]!.split(" ")[0])).toBeGreaterThan(116);
});
test("nobody greets somebody who stands at the till without any goods, and nobody twice", () => {
  const t = town({ nico: { spot: "checkout" }, vale: { spot: "checkout" } }), nico = person(t, "nico");
  for (let s = 100; s < 130; s++) { t.at(s); expect(nico.me.due(t.world, s)).toBe(false); }
});
test("the seller is who works the post where people pay, whatever their role is called, and a place without a till has none", () => {
  const as = (place: string) => {
    const t = town({ rosa: { place, spot: place === "bar" ? "machine" : "desk" }, vale: { place, spot: place === "bar" ? "counter" : "desk" } }), seen: string[] = [];
    const words = { momentOf: () => undefined, momentLines: (move: string, listener: string, info: { as?: string }) => { seen.push([move, listener, info.as].join(" ")); return ["Hello."]; } };
    for (const id of ["rosa", "vale"]) {
      const me = moments({ ...spec(id), role: "Retired tailor" } as AgentMindSpec, nature(.7), () => .5, new Map(), words);
      t.at(100); me.notice(t.world, 100); t.at(104); me.notice(t.world, 104);
      me.options({ world: t.world, now: 104, near: [], needs: { hunger: 0, tiredness: 0, company: 0, duty: 0, curiosity: 0, comfort: 0 }, room: "", exits: [], departing: false, busy: false, legal: [], add: () => {}, handle: who => "@" + who });
    }
    return seen;
  };
  expect(as("bar")).toEqual(["till.greet vale seller", "till.greet rosa customer"]);
  expect(as("school")).toEqual([]);
});
test("a seller at a shelf is wanted when somebody puts goods down at the till, and the hello comes before other talk", () => {
  const t = town({ nico: { spot: "aisle 1", task: { action: "restock noodles", startedSec: 90, durationSec: 60 } }, vale: { spot: "checkout", task: unload(100) } }), nico = person(t, "nico");
  expect(nico.me.due(t.world, 100)).toBe(true);
  delete t.state.get("vale")!.task;
  expect(nico.me.due(t.world, 101)).toBe(false);
  const home = town({ lucia: { place: "flat", room: "kitchen" }, rosa: { place: "flat", room: "kitchen" } }), lucia = person(home, "lucia", .7, { rosa: "flat" }, "vega");
  const chat: Option = { verb: "say", params: {}, goal: "talk/ask", drive: "company", finish: true, talk: [{ fact: "something to say", points: 3 }], speech: { act: "ask", topic: "work", listener: "rosa" } };
  lucia.choose({ legal: [chat] });
  expect(sum(chat)).toBe(-5);
});
test("a shy person rather nods, and a sociable one rather speaks", () => {
  const first = (sociability: number) => {
    const t = town({ nico: { spot: "checkout" }, vale: { spot: "checkout", task: unload(100) } }), vale = person(t, "vale", sociability);
    t.at(100); vale.choose(); t.at(104);
    return vale.choose().sort((a, b) => sum(b) - sum(a))[0]!.verb;
  };
  expect([first(.1), first(.9)]).toEqual(["use", "say"]);
});
test("a guest looks for the person they came to see, greets, stays and says goodbye first", () => {
  const t = town({ lucia: { place: "flat", room: "living room" }, rosa: { place: "flat", room: "kitchen" } }), lucia = person(t, "lucia", .7, { rosa: "flat" }, "vega");
  const look = lucia.choose({ exits: ["kitchen", "bedroom"] });
  expect(look.map(o => o.goal + "/" + o.params.to)).toEqual(["company/guest/kitchen"]);
  t.state.get("lucia")!.room = "kitchen"; t.at(110);
  const watch: Option = { verb: "go", params: { to: "living room" }, goal: "watch", drive: "curiosity", finish: false };
  lucia.choose(); t.at(113);
  const met = lucia.choose({ legal: [watch] }), hello = met.find(o => o.speech)!;
  expect(hello.speech).toMatchObject({ topic: "visit", fact: "visit.greet", listener: "rosa" });
  expect(watch.why?.at(-1)?.[1]).toBeLessThan(-3);
  lucia.me.remember(hello, 113);
  t.state.get("rosa")!.room = "living room"; t.at(200);
  const away = lucia.choose({ departing: true, exits: ["living room"] });
  expect(away.filter(o => o.goal === "say goodbye")).toEqual([]);
});
test("a guest who finds nobody looks again after a while, and the host who heard the door comes to look", () => {
  const t = town({ lucia: { place: "flat", room: "living room" }, rosa: { place: "flat", room: "bathroom" } }), lucia = person(t, "lucia", .7, { rosa: "flat" }, "vega"), rosa = person(t, "rosa", .7, { lucia: "vega" }, "flat");
  const goes = (who: typeof lucia, exits: string[]) => who.choose({ exits }).map(o => o.params.to);
  const read: Option = { verb: "use", params: {}, goal: "read", drive: "curiosity", finish: true, requiresSec: 900 };
  expect(goes(lucia, ["kitchen"])).toEqual(["kitchen"]);
  t.state.get("lucia")!.room = "kitchen"; t.at(106);
  expect(lucia.choose({ exits: ["living room"], legal: [read] })).toEqual([read]);
  expect(read.why).toEqual([["I came to see Rosa", -4]]);
  t.at(220);
  expect(goes(lucia, ["living room"])).toEqual(["living room"]);
  expect(goes(rosa, ["living room", "kitchen"])).toEqual(["living room", "kitchen"]);
  t.state.get("lucia")!.place = "shop";
  expect(goes(rosa, ["living room", "kitchen"])).toEqual([]);
});
test("who leaves and saw the host in another room goes there once to say goodbye", () => {
  const t = town({ lucia: { place: "flat", room: "kitchen" }, rosa: { place: "flat", room: "kitchen" } }), lucia = person(t, "lucia", .7, { rosa: "flat" }, "vega");
  lucia.choose(); t.at(120);
  t.state.get("lucia")!.room = "living room";
  expect(lucia.choose({ departing: true, exits: ["kitchen"] }).map(o => o.goal)).toEqual(["say goodbye"]);
  expect(lucia.choose({ departing: true, exits: ["kitchen"] })).toEqual([]);
  t.state.get("lucia")!.room = "kitchen"; t.at(126);
  expect(lucia.choose({ departing: true }).some(o => o.speech?.fact === "visit.bye")).toBe(true);
});
test("at a door of somebody known nobody leaves without a word or a nod, at a till a tired mind may be elsewhere", () => {
  const silent = (where: "shop" | "flat") => {
    const t = town(where === "shop" ? { nico: { spot: "checkout" }, vale: { spot: "checkout", task: unload(100) } } : { nico: { place: "flat", room: "kitchen" }, vale: { place: "flat", room: "kitchen" } });
    const me = moments(spec("vale", "vega"), nature(.5), key => key.endsWith("/aside") ? .01 : .5, new Map([["nico", "flat"]])), legal: Option[] = [];
    me.notice(t.world, 100); t.at(104); me.notice(t.world, 104);
    me.options({ world: t.world, now: 104, near: [], needs: { hunger: 0, tiredness: .5, company: 0, duty: 0, curiosity: 0, comfort: 0 }, room: "kitchen", exits: [], departing: false, busy: false, legal, add: o => legal.push(o), handle: who => "@" + who });
    return Math.max(...legal.map(sum)) < 8;
  };
  expect([silent("shop"), silent("flat")]).toEqual([true, false]);
});
test("who has already said something at the till says the next word less readily", () => {
  const bye = (said: string[]) => {
    const t = town({ nico: { spot: "checkout" }, vale: { spot: "checkout", task: unload(100) } }), vale = person(t, "vale", .5);
    t.at(100); vale.choose();
    for (const kind of said) vale.me.remember({ verb: "say", params: {}, goal: "moment/" + kind, drive: "company", finish: true, speech: { act: "greet", topic: "till", listener: "nico" } }, 104);
    delete t.state.get("vale")!.task; t.record.push({ kind: "bank", agent: "vale", party: "place:shop", from: "cash", tick: 120 });
    t.at(120); vale.me.notice(t.world, 120); t.at(126);
    return sum(vale.choose().find(o => o.speech?.fact === "till.bye"));
  };
  expect(bye(["greet", "pay"])).toBeCloseTo(bye([]) - 5, 6);
});
test("the state of a visit is the same after saving and loading", () => {
  const t = town({ lucia: { place: "flat", room: "kitchen" }, rosa: { place: "flat", room: "kitchen" } }), a = person(t, "lucia", .7, { rosa: "flat" }, "vega"), b = person(t, "lucia", .7, { rosa: "flat" }, "vega");
  a.choose(); t.at(103);
  b.me.clock.load(a.me.clock.save());
  expect(b.choose()).toEqual(a.choose());
});
test("every plain line is read back as its own kind", () => {
  const words = plainMoments(id => names[id]!);
  for (const move of ["till.greet", "till.total", "till.thanks", "till.bye", "visit.greet", "visit.seat", "visit.bye"] as const)
    for (const line of words.momentLines(move, "rosa", { price: "$85" })!) expect(kindOf(words.momentOf(line)!)).toBe(kindOf(move));
  expect(words.momentLines("visit.drink", "rosa", {})).toBeUndefined();
});
test("words of a real world reach the moment and the open want", async () => {
  const { world, act, pass } = flat({}), p = nature(.7), now = () => world.seconds(), near = [{ id: "ana", warmth: .6, familiar: true, greeted: false }];
  const host = moments({ id: "ben", name: "Ben", home: "flat" } as AgentMindSpec, p, () => .5, new Map([["ana", "office"]])), wants = openWants("ben", p, () => .5);
  const hear = async (text: string) => {
    await act("ana", "say", { to: "@ben", text });
    for (let i = 0; i < 6; i++) { await pass(1); host.notice(world, now()); wants.update(now(), undefined, world.of("ben").heard); }
  };
  host.notice(world, now());
  wants.options({ world, now: now(), room: "kitchen", home: true, exits: [], missing: "scissors", near: false, busy: false, departing: false, legal: [], add: () => {}, inEarshot: near, handle: who => "@" + who, canGive: () => false });
  wants.remember({ verb: "say", params: {}, goal: "ask", drive: "company", finish: true, speech: { act: "ask", topic: "request", listener: "ana", fact: "scissors", expression: { reason: "cut" } } } as unknown as Option, now());
  await hear("Not right now, sorry.");
  expect(wants.facts(now(), "scissors")).toMatchObject({ thing: "scissors", waits: true });
  await hear("I have to go. Bye.");
  const legal: Option[] = [];
  host.options({ world, now: now(), near, needs: { hunger: 0, tiredness: 0, company: 0, duty: 0, curiosity: 0, comfort: 0 }, room: "kitchen", exits: [], departing: false, busy: false, legal, add: o => legal.push(o), handle: who => "@" + who });
  expect(legal.map(o => o.speech?.fact)).toContain("visit.bye.back");
});
