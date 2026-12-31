import { loadMindModule } from "./mind-payload.ts";
import { societyModule, type MoltnetMessage } from "./society-payload.ts";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { createAutonomy } from "./society-autonomy.ts";
import { createWorld, worldPlace } from "./society-world.ts";

export const mind = societyModule({ ...await loadMindModule() });
const agent = (id: string, name: string, home = "flat", age = 35): AgentMindSpec => ({ id, name, body: "llm", rules: "deterministic", voice: false, home, age });

export function setup(items?: AgentMindSpec["items"], shelf?: import("./society-world.ts").WorldOptions["shelf"]) {
  const clock = { time: "08:00", minute: 480, day: 0 };
  const where: Record<string, Whereabouts> = {
    lucia: { place: "flat", moving: false, activity: "eat" },
    diego: { place: "flat", moving: false, activity: "eat" },
    alma: { place: "flat", moving: false, activity: "eat" },
    nico: { place: "shop", moving: false },
  };
  const view: WorldView = {
    get time() { return clock.time; },
    get minute() { return clock.minute; },
    get day() { return clock.day; },
    places: [{ id: "flat", name: "Vega Flat", kind: "home" }, { id: "shop", name: "Día", kind: "shop" }],
    where: (id) => where[id] ?? { moving: false },
  };
  const agents = [agent("lucia", "Lucía Vega", "flat", 37), agent("diego", "Diego Ruiz", "flat", 39), agent("alma", "Alma Ruiz", "flat", 8), agent("nico", "Nico Costa", "studio", 28)];
  const child = agents.find(a => a.id === "alma");
  if (child) child.parents = [{ id: "lucia", title: "mother" }, { id: "diego", title: "father" }];
  if (items && agents[0]) agents[0].items = items;
  const places = [worldPlace({ id: "flat", name: "Vega Flat", kind: "home" }), worldPlace({ id: "shop", name: "Día", kind: "shop" })];
  const wakes: string[] = [], delivered: import("./society-world.ts").HeardDetail[] = [];
  const autonomyRef: { current?: ReturnType<typeof createAutonomy> } = {};
  const world = createWorld({
    seed: "auto-test", agents, places, view, ...(shelf && { shelf }),
    onHeard: detail => delivered.push(detail),
    wake: (id, why) => { wakes.push(id + ":" + why); autonomyRef.current?.wake(id, why, 1); },
  });
  const rooms = new Map<string, MoltnetMessage[]>();
  const transport = {
    roomMessages: async (id: string) => ({ messages: rooms.get(id) ?? [] }),
  };
  const autonomy = createAutonomy({ mind, world, view, transport, agents, seed: "auto-test", startDate: "2020-03-25", track: (p) => p });
  autonomyRef.current = autonomy;
  world.settle(new Map());
  wakes.length = 0;
  return { clock, where, view, agents, world, autonomy, wakes, rooms, delivered };
}
