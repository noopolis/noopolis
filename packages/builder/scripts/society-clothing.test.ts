import { describe, expect, it } from "vitest";
import { defaultDressRules, placeSetup, wakeParts, type WeatherNow } from "@noopolis/model";
import { clothingWake, dressAgent, mechanicalDress } from "./society-clothing.ts";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { loadMindModule } from "./mind-payload.ts";
import { societyModule } from "./society-payload.ts";
import { verbTools } from "./society-verbs.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const home = placeSetup([{ bundle: "room-with-rules" }, { bundle: "wardrobe" }]);
const everyday = { top: "shirt", legs: "trousers", feet: "shoes", accessory: "bag" };
const cold: WeatherNow = { temperature: 4, rain: 0 };

describe("changing clothes", () => {
  it("wears into the garment's slot and takes off only what is worn", () => {
    expect(dressAgent(everyday, { wears: "umbrella" })).toEqual({ clothes: { ...everyday, accessory: "umbrella" }, text: "You put on the umbrella." });
    expect(dressAgent(everyday, { wears: "shirt" }).text).toBe("You already wear the shirt.");
    expect(dressAgent(everyday, { takesOff: "coat" })).toEqual({ clothes: everyday, text: "You are not wearing coat." });
    expect(dressAgent(everyday, { wears: "jetpack" }).text).toBe("There is no jetpack to wear here.");
  });

  it("shows what is worn in the wake and how it feels only outdoors in weather", () => {
    expect(clothingWake(everyday, cold, true)).toEqual({ wearing: "a shirt, trousers, shoes and a bag", feel: "You feel cold and dry." });
    expect(clothingWake(everyday, cold, false)).toEqual({ wearing: "a shirt, trousers, shoes and a bag" });
    expect(clothingWake({}, undefined, true)).toEqual({ wearing: "nothing over your underclothes" });
  });
});

describe("the dress rule over a place's actions", () => {
  const fixed = { seed: "run", id: "anouk", rules: "deterministic" as const };
  it("puts a coat on from the wardrobe when it is cold, and nothing without a wardrobe or weather", () => {
    expect(mechanicalDress(home, everyday, cold, defaultDressRules, fixed)).toEqual({ dress: { wears: "coat", takesOff: undefined }, thing: "wardrobe", name: "wear coat" });
    expect(mechanicalDress(placeSetup([{ bundle: "room-with-rules" }]), everyday, cold, defaultDressRules, fixed)).toBeUndefined();
    expect(mechanicalDress(home, everyday, undefined, defaultDressRules, fixed)).toBeUndefined();
  });

  it("gives seeded bodies their own threshold, the same on every replay", () => {
    const air: WeatherNow = { temperature: 11, rain: 0 };
    const picks = (seed: string) => Array.from({ length: 30 }, (_, index) => !!mechanicalDress(home, everyday, air, defaultDressRules, { seed, id: "agent-" + index, rules: "stochastic" }));
    expect(picks("run")).toEqual(picks("run"));
    expect(new Set(picks("run")).size).toBe(2);
    expect(mechanicalDress(home, everyday, air, defaultDressRules, fixed)?.name).toBe("wear coat");
  });
});

describe("a mind changing at home", () => {
  it("uses the wardrobe like any thing, records it, and feels the difference outdoors", async () => {
    const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);
    const where: Record<string, Whereabouts> = { anouk: { place: "home", moving: false } };
    const view: WorldView = { time: "07:30", minute: 450, places: [], where: (id) => where[id] ?? { moving: false }, weather: cold };
    const anouk: AgentMindSpec = { id: "anouk", name: "Anouk", body: "llm", rules: "deterministic", voice: false, home: "home", clothes: everyday };
    const places = [worldPlace({ id: "home", name: "Anouk's flat", kind: "home", bundles: [{ bundle: "room-with-rules" }, { bundle: "wardrobe" }] })];
    const world = createWorld({ seed: "run", agents: [anouk], places, view, wake: () => {}, clothing: defaultDressRules });
    world.settle(new Map());
    const acted: string[] = [];
    const transport = { roomMessages: async () => ({ messages: [] }), send: async () => {} };
    const use = verbTools({
      mind, world, transport, networks: [], phoneRoom: (a, b) => a + b, goPlace: () => {}, board: () => {}, leave: () => {},
      acted: (_who, text) => acted.push(text), said: () => {}, wake: () => {},
    }, "anouk").find((tool) => tool.name === "use");
    const wake = () => wakeParts(world.wakeInput("anouk", { reach: [], posts: [], messages: 0 }));
    expect(wake().things).toContain("wardrobe: wear coat or wear cloak or wear raincoat or wear sweater or wear hat or wear umbrella or take off coat or take off cloak or take off raincoat or take off sweater or take off hat or take off umbrella");
    expect(wake().where).toBe("You are in Anouk's flat (home), at the living room. You wear a shirt, trousers, shoes and a bag.");
    const said = (await use?.execute("call", { thing: "wardrobe", action: "wear coat" }))?.content.map((part) => part.text ?? "").join("");
    expect(said).toBe("You put on the coat.");
    expect(acted).toEqual(["puts on the coat"]);
    expect(world.record.filter((entry) => entry.kind === "dress")).toEqual([expect.objectContaining({ agent: "anouk", thing: "wardrobe", wears: "coat", place: "home" })]);
    where.anouk = { moving: true, to: "work" };
    expect(wake().where).toBe("You are outside. You wear a shirt, trousers, shoes, a coat and a bag. You feel mild and dry.");
  });
});
