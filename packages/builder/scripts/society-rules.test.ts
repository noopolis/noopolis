import { describe, expect, it } from "vitest";
import { wakeText, type CivicView } from "@noopolis/model";
import { loadMindModule } from "./mind-payload.ts";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { societyModule } from "./society-payload.ts";
import { verbTools } from "./society-verbs.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);

/** Ana, an AI mind, in the park at 18:05; the rulebook in force comes with each frame. */
function park(civic: CivicView, libraryHours?: [number, number][]) {
  const where: Record<string, Whereabouts> = { ana: { place: "plaza", moving: false } };
  const view: WorldView = { time: "18:05", minute: 1085, places: [], where: (id) => where[id] ?? { moving: false }, civic };
  const places = [worldPlace({ id: "home", name: "Home", kind: "home", bundles: [{ bundle: "room-with-rules" }] }),
    worldPlace({ id: "plaza", name: "Plaza Almagro", kind: "park", bundles: [{ bundle: "open-space" }] }),
    worldPlace({ id: "library", name: "Community library", kind: "work", bundles: [{ bundle: "room-with-rules" }], ...(libraryHours && { hours: libraryHours }) })];
  const ana: AgentMindSpec = { id: "ana", name: "Ana Paz", body: "llm", rules: "deterministic", voice: false, home: "home" };
  const gone: string[] = [];
  const world = createWorld({ seed: "rules", agents: [ana], places, view, wake: () => {} });
  const tools = verbTools({
    mind, world, transport: { roomMessages: async () => ({ messages: [] }), send: async () => undefined }, networks: [], phoneRoom: (a, b) => a + "--" + b,
    goPlace: (_who, to) => gone.push(to), board: () => {}, leave: () => {}, acted: () => {}, said: () => {}, wake: () => {},
  }, "ana");
  const go = async (to: string): Promise<string> =>
    (await tools.find((tool) => tool.name === "go")?.execute("call", { to }))?.content.map((part) => part.text ?? "").join("") ?? "";
  world.settle(new Map());
  return { world, go, gone };
}

const evening: CivicView = { rules: ["Park hours (v2): Everyone must stay out of Plaza Almagro, from 18:00 to 08:00."], home: {}, closed: { plaza: "Park hours" } };

describe("an AI mind under the rulebook", () => {
  it("reads the city's rules and what they ask of it now in its wake, and the shut park leaves its Exits", () => {
    const { world } = park(evening);
    const wake = wakeText(world.wakeInput("ana", { reach: [], posts: [], messages: 0 }));
    expect(wake).toContain("City rules: Park hours (v2): Everyone must stay out of Plaza Almagro, from 18:00 to 08:00.");
    expect(wake).toContain("Now: Plaza Almagro is closed now by the rule Park hours.");
    expect(world.targets("ana").fields["go.to"]).not.toContain("Plaza Almagro");
  });

  it("is turned away from a shut place and kept home during quiet hours, while home stays open", async () => {
    const shut = park(evening);
    shut.world.settle(new Map([["ana", "plaza"]]));
    expect(await shut.go("Community library")).toBe("On the way to Community library.");
    const quiet = park({ rules: [], home: { ana: "Quiet hours" }, closed: {} });
    expect(await quiet.go("Community library")).toBe("The rule Quiet hours keeps you home now. Go to Home.");
    expect(await quiet.go("Home")).toBe("On the way to Home.");
    expect(quiet.gone).toEqual(["home"]);
    const away = park({ rules: [], home: {}, closed: { library: "Library hours" } });
    expect(await away.go("Community library")).toBe("Community library is closed now by the rule Library hours.");
    const late = park({ rules: [], home: {}, closed: {} }, [[540, 1020]]);
    expect(await late.go("Community library")).toBe("Community library is closed until 09:00.");
    expect(late.world.targets("ana").fields["go.to"]).not.toContain("Community library");
    expect(away.gone).toEqual([]);
  });

  it("reads its group's meeting in its wake while it holds, with or without city rules", () => {
    const meet = { ana: { place: "library", text: "Neighbours' Circle meets at Community library until 11:30" } };
    const { world } = park({ rules: [], home: {}, closed: {}, meet });
    expect(wakeText(world.wakeInput("ana", { reach: [], posts: [], messages: 0 })))
      .toContain("Now: Your group meets now: Neighbours' Circle meets at Community library until 11:30.");
  });
});
