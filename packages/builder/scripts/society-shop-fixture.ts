import { loadMindModule } from "./mind-payload.ts";
import { societyModule, type MoltnetMessage } from "./society-payload.ts";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { createAutonomy } from "./society-autonomy.ts";
import { verbTools } from "./society-verbs.ts";
import { createWorld, worldPlace } from "./society-world.ts";

export const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);

export function shopFixture(signs: string[] = [], neighborName = "Rosa Paz", timed=false) {
  const clock = { time: "08:40", minute: 520, day: 0, simTimeSec: 520 * 60 };
  const where: Record<string, Whereabouts> = {
    lucia: { place: "dia-market", moving: false },
    nico: { place: "dia-market", moving: false },
    rosa: { moving: true, from: "home-rosa", to: "dia-market", progress: 0.15 },
  };
  const view: WorldView = {
    get time() { return clock.time; },
    get minute() { return clock.minute; },
    get day() { return clock.day; },
    get simTimeSec() { return clock.simTimeSec; },
    places: [
      { id: "home-vega", name: "Vega Flat", kind: "home" },
      { id: "home-rosa", name: "Rosa's Flat", kind: "home" },
      { id: "dia-market", name: "Día supermarket", kind: "shop" },
    ],
    where: (id) => where[id] ?? { moving: false },
  };
  const agents: AgentMindSpec[] = [
    {
      id: "lucia", name: "Lucía Vega", body: "llm", rules: "deterministic", voice: false, home: "home-vega",
      items: [{ id: "card", kind: "tool", label: "debit card", count: 1 }],
      bank: { balance: 1000, creditLimit: 0 },
    },
    {
      id: "nico", name: "Nico Costa", body: "llm", rules: "deterministic", voice: false, home: "home-nico",
      bank: { balance: 500, creditLimit: 0 },
    },
    { id: "rosa", name: neighborName, body: "llm", rules: "deterministic", voice: false, home: "home-rosa" },
  ];
  const places = [
    worldPlace({ id: "home-vega", name: "Vega Flat", kind: "home" }, ["banking"]),
    worldPlace({ id: "home-rosa", name: "Rosa's Flat", kind: "home" }, ["banking"]),
    worldPlace({
      id: "dia-market", name: "Día supermarket", kind: "shop", label: "grocery", members: ["nico"],
      bundles: [
        { bundle: "room-with-rules", params: { signs, spots: ["checkout"], rules: "Keep two meters apart." } },
        { bundle: "machine", params: { machine: "checkout till", menu: [{ item: "milk", price: 62 }, { item: "flour", price: 48 }] } },
        { bundle: "payroll", params: { till: 25000, wage: 1200, payday: 14 } },
      ],
    }, ["banking"]),
  ];
  const wakes: string[] = [], spots: string[] = [], inspected: string[] = [], said: string[] = [], acted: string[] = [];
  const autonomyRef: { current?: ReturnType<typeof createAutonomy> } = {};
  const world = createWorld({
    seed: "shop-enc", agents, places, view, packages: ["banking"],
    wake: (id, why) => { wakes.push(id + ":" + why); autonomyRef.current?.wake(id, why, 0); },
  });
  const rooms = new Map<string, MoltnetMessage[]>();
  const transport = {
    roomMessages: async (id: string) => ({ messages: rooms.get(id) ?? [] }),
    send: async () => {},
  };
  const autonomy = createAutonomy({ mind, world, view, transport, agents, seed: "shop-enc", track: (p) => p });
  autonomyRef.current = autonomy;
  const tools = (id: string) => verbTools({
    mind, world, transport, networks: [], phoneRoom: (a, b) => [a, b].sort().join("--"),
    ...(timed && {onHomeAction:(t:Omit<import("./society-task-state.ts").HomeTask,"startedSec">)=>autonomy.tasks.start({...t,startedSec:world.seconds()})}),
    goPlace: () => {}, board: () => {}, leave: () => {}, interruptTask: autonomy.tasks.interrupt,
    acted: (who, text) => acted.push(who + " " + text),
    said: (who, place, text) => said.push(who + "@" + place + ": " + text),
    wake: (who, why) => { wakes.push(who + ":" + why); autonomy.wake(who, why, 0); },
    onSpot: (who, place, room) => spots.push(who + "@" + place + ":" + room),
    onInspect: (who, mem) => inspected.push(who + "|" + mem),
  }, id);
  const begin = async (id: string, verb: string, params: object = {}) =>
    (await tools(id).find((t) => t.name === verb)!.execute("c", params)).content.map((p) => p.text ?? "").join("");
  function elapse(seconds: number) {
    const minute = Math.floor(clock.simTimeSec / 60);
    clock.simTimeSec += seconds;
    clock.minute += Math.floor(clock.simTimeSec / 60) - minute;
    view.tick = (view.tick ?? 0) + seconds;
    world.clock(view.tick);
    if (timed) autonomy.tasks.advance(world.seconds());
  }
  // Most shop tests ask about the next action after reaching a section.
  // Tests that observe the journey use begin and step the clock directly.
  const call = async (id: string, verb: string, params: object = {}) => {
    const result = await begin(id, verb, params);
    const trip = world.roomWalks.get(id);
    if (verb === "go" && typeof trip === "object") {
      elapse(trip.start + trip.seconds - clock.simTimeSec);
    }
    return result;
  };
  world.settle(new Map());
  return { begin, elapse, clock, where, view, agents, world, autonomy, call, wakes, spots, inspected, said, acted };
}
