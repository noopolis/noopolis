import { describe, expect, it } from "vitest";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { createAutonomy } from "./society-autonomy.ts";
import { clockSec, createCompanionSync, holdNote, parseCompanionGo, resolveFollowTarget } from "./society-companions.ts";
import { passingPhrase, type EncounterRelation } from "./society-encounters.ts";
import { loadMindModule } from "./mind-payload.ts";
import { startSociety, type SocietyEvent } from "./society-mind.ts";
import { societyModule } from "./society-payload.ts";
import { verbTools } from "./society-verbs.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);
const NAMES = { lucia: "Lucía Vega", tomas: "Tomás Vega", nico: "Nico Costa" };
const HOME = { id: "flat", name: "Vega Flat", kind: "home" as const };
const DIA = { id: "dia-market", name: "Día supermarket", kind: "shop" as const };
const PARK = { id: "park", name: "Room with a view", kind: "park" as const };
const agent = (id: keyof typeof NAMES, more: Partial<AgentMindSpec> = {}): AgentMindSpec =>
  ({ id, name: NAMES[id], body: "llm", rules: "deterministic", voice: false, home: "flat", ...more });

/** Three neighbours in one flat, the real verbs over the real world, and a list of who set off. */
function flat() {
  const clock = { simTimeSec: 32400 };
  const where: Record<string, Whereabouts> = Object.fromEntries(Object.keys(NAMES).map((id) => [id, { place: "flat", moving: false }]));
  const view: WorldView = {
    time: "09:00", minute: 540, day: 0, get simTimeSec() { return clock.simTimeSec; },
    places: [HOME, DIA, PARK], where: (id) => where[id] ?? { moving: false },
  };
  const agents = [agent("lucia"), agent("tomas"), agent("nico")];
  const wakes: string[] = [], gone: string[] = [];
  const transport = { roomMessages: async () => ({ messages: [] }), send: async () => {} };
  const world = createWorld({ seed: "walk", agents, view, places: view.places.map((place) => worldPlace(place)), wake: (id, why) => { wakes.push(id + ":" + why); autonomy.wake(id, why); } });
  const autonomy = createAutonomy({ mind, world, view, transport, agents, seed: "walk", track: (work) => work });
  const sync = createCompanionSync({ world, wake: world.notify, dispatchGo: (id, to) => gone.push(id + ">" + to) });
  const go = async (id: string, to: string, verb = "go"): Promise<string> => {
    const tools = verbTools({
      mind, world, transport, networks: [], phoneRoom: (a, b) => a + b, board: () => {}, leave: () => {}, acted: () => {}, said: () => {}, wake: world.wake,
      goPlace: (who, place, companion) => holdNote(sync.requestGo(who, place, world.places.get(place)!.name, companion, clockSec(view)), world.places.get(place)!.name, world.nameOf),
      followTarget: (who) => resolveFollowTarget(who, world, sync),
    }, id);
    return (await tools.find((tool) => tool.name === verb)!.execute("c", verb === "go" ? { to } : { for: to })).content.map((part) => part.text ?? "").join("");
  };
  world.settle(new Map());
  return { clock, where, view, world, wakes, gone, sync, go, autonomy };
}

describe("reading a go with someone", () => {
  const who = (name: string): string | undefined => (/^@?tom[aá]s$/i.test(name) ? "tomas" : undefined);
  it.each([
    ["Día supermarket with @tomas", "Día supermarket", "tomas"],
    ["Día supermarket together with Tomás.", "Día supermarket", "tomas"],
    ["with @tomas", "", "tomas"], ["alongside @tomas", "", "tomas"], ["follow @tomas", "", "tomas"], ["@tomas", "", "tomas"],
    ["Día supermarket", "Día supermarket", undefined],
    ["Room with a view", "Room with a view", undefined],
    ["Room with a view with @tomas", "Room with a view", "tomas"],
  ])("reads %s", (raw, placeQuery, companionId) => {
    expect(parseCompanionGo(raw, who)).toEqual({ placeQuery, ...(companionId && { companionId }) });
  });
});

describe("setting out together", () => {
  it("holds the door for a named companion and sends both on the same tick", async () => {
    const { go, gone, wakes, world } = flat();
    expect(await go("lucia", "Día supermarket with @tomas")).toContain("wait a moment at the door for Tomás Vega");
    expect(gone).toEqual([]);
    expect(wakes).toContain("tomas:Lucía Vega is heading out to Día supermarket with you");
    expect(world.of("tomas").notes).toEqual(["Lucía Vega is heading out to Día supermarket with you"]);
    expect(await go("tomas", "with @lucia")).toBe("On the way to Día supermarket with Lucía Vega.");
    expect(gone).toEqual(["lucia>dia-market", "tomas>dia-market"]);
    expect(world.record).toContainEqual(expect.objectContaining({ kind: "companion-sync", agents: ["lucia", "tomas"], to: "dia-market" }));
  });

  it("leaves alone at once when the companion declines, but not for a turn that began before the invitation", async () => {
    const { go, gone, sync } = flat();
    sync.onTurnStart("tomas");
    await go("lucia", "Día supermarket with @tomas");
    sync.onTurnDone("tomas", undefined);
    expect(gone).toEqual([]);
    sync.onTurnStart("tomas");
    sync.onTurnDone("tomas", "park");
    expect(gone).toEqual(["lucia>dia-market"]);
  });

  it("leaves alone after the hold runs out, and is still followed on the way", async () => {
    const { go, gone, sync, clock, view, where } = flat();
    await go("lucia", "Día supermarket with @tomas");
    sync.flush(clockSec(view) + 14);
    expect(gone).toEqual([]);
    clock.simTimeSec += 15;
    sync.flush(clockSec(view));
    expect(gone).toEqual(["lucia>dia-market"]);
    await go("tomas", "with @lucia");
    where.lucia = { moving: true, from: "flat", to: "dia-market", progress: 0.1 };
    await go("nico", "Día supermarket with @lucia");
    expect(gone).toEqual(["lucia>dia-market", "tomas>dia-market", "nico>dia-market"]);
  });

  it("cancels the trip of a holder who fell asleep", async () => {
    const { go, gone, sync, where, clock } = flat();
    await go("lucia", "Día supermarket with @tomas");
    where.lucia = { place: "flat", moving: false, sleeping: true };
    sync.flush(clock.simTimeSec + 60);
    expect([gone, sync.holdTarget("lucia")]).toEqual([[], undefined]);
  });

  it("holds briefly for someone who waits for the walker, by handle or by name", async () => {
    for (const waiting of ["@tomas", "Tomás to be ready"]) {
      const { go, gone, wakes } = flat();
      await go("lucia", waiting, "wait");
      await go("tomas", "Día supermarket");
      expect(gone).toEqual([]);
      expect(wakes).toContain("lucia:Tomás Vega is heading out to Día supermarket");
      await go("lucia", "Día supermarket");
      expect(gone).toEqual(["tomas>dia-market", "lucia>dia-market"]);
    }
  });

  it("waits by the door for a companion with no trip yet, and goes alone when nobody is asked", async () => {
    const { go, gone, world } = flat();
    expect(await go("lucia", "with @tomas")).toBe("You wait by the door to walk with Tomás Vega.");
    expect(world.of("lucia").waitingFor).toBe("@tomas");
    await go("nico", "Room with a view");
    expect(gone).toEqual(["nico>park"]);
  });

  it("sends exactly one go act each through a whole mind run", async () => {
    const acts: Extract<SocietyEvent, { kind: "act" }>[] = [];
    const test = { source: "test", ref: "test", provider: "faux", model: "faux-1" } as const;
    const agents = [agent("lucia", { day: [{ at: 540, to: "dia-market" }], brief: 'Script: go {"to":"Día supermarket with @tomas"}' }), agent("tomas", { brief: 'Script: go {"to":"with @lucia"}' })];
    const inMemory = { ...mind, openBrowserMemory: (options: Parameters<typeof mind.openBrowserMemory>[0]) => mind.openBrowserMemory({ ...options, ledger: "memory" }) };
    const run = await startSociety(inMemory, { agents, places: [HOME, DIA], models: { lucia: test, tomas: test }, narrator: null, local: null, seed: "walk", beatMs: 0, post: (event) => { if (event.kind === "act" && event.go) acts.push(event); } });
    for (let tick = 0; tick < 40; tick += 1) {
      run.observe({ time: "09:00", minute: 540, day: 0, tick, simTimeSec: 32400 + tick, agents: agents.map(({ id }) => ({ id, place: "flat", moving: false })) });
      run.step();
      await run.idle();
    }
    run.stop();
    expect(acts.map((act) => [act.agent, act.go && "to" in act.go && act.go.to])).toEqual([["lucia", "dia-market"], ["tomas", "dia-market"]]);
    expect(acts[0]!.beat).toBe(acts[1]!.beat);
    expect(new Set(acts.map((act) => act.go?.act_id)).size).toBe(2);
  }, 30000);

  it("coordinates cross-floor neighbors in one building so downstairs joins as upstairs reaches their landing", async () => {
    const clock = { simTimeSec: 32400 };
    const F2 = { id: "f2", name: "Floor 2 Flat", kind: "home" as const, building: "palacio" };
    const F5 = { id: "f5", name: "Floor 5 Flat", kind: "home" as const, building: "palacio" };
    const where: Record<string, Whereabouts> = {
      lucia: { place: "f2", moving: false, y: 3.43 },
      tomas: { place: "f5", moving: false, y: 7.18 },
    };
    const view: WorldView = { time: "09:20", minute: 560, day: 0, get simTimeSec() { return clock.simTimeSec; }, places: [F2, F5, DIA], where: (id) => where[id] ?? { moving: false } };
    const agents = [agent("lucia", { home: "f2" }), agent("tomas", { home: "f5" })];
    const gone: string[] = [];
    const world = createWorld({ seed: "stairs", agents, view, places: view.places.map((p) => worldPlace(p)), wake: () => {} });
    const sync = createCompanionSync({ world, view, wake: world.notify, dispatchGo: (id, to) => gone.push(id + ">" + to) });
    world.settle(new Map());

    // Upstairs Tomás invites downstairs Lucía: Tomás starts descending right away and notifies Floor 2.
    const r1 = sync.requestGo("tomas", "dia-market", "Día supermarket", "lucia", clock.simTimeSec);
    expect(r1.held).toBe(false);
    expect(gone).toEqual(["tomas>dia-market"]);
    expect(world.of("lucia").notes[0]).toContain("heading downstairs to Día supermarket");

    // Tomás is walking down from Floor 5 (y=6.1); Lucía joins and holds at her Floor 2 landing until y <= 4.53.
    where.tomas = { moving: true, from: "f5", to: "dia-market", y: 6.1 };
    const r2 = sync.requestGo("lucia", "dia-market", "Día supermarket", "tomas", clock.simTimeSec + 5);
    expect(r2).toMatchObject({ held: true, rendezvous: true, withId: "tomas" });
    expect(gone).toEqual(["tomas>dia-market"]);

    // Still upstairs at y=5.0 -> Lucía keeps waiting; once Tomás reaches Floor 2 (y=4.2) -> Lucía steps out with him!
    where.tomas = { moving: true, from: "f5", to: "dia-market", y: 5.0 };
    sync.flush(clock.simTimeSec + 10);
    expect(gone).toEqual(["tomas>dia-market"]);
    where.tomas = { moving: true, from: "f5", to: "dia-market", y: 4.2 };
    sync.flush(clock.simTimeSec + 15);
    expect(gone).toEqual(["tomas>dia-market", "lucia>dia-market"]);

    // Repeated upstairs go during rendezvous never double-dispatches, and timeout never logs a false companion-sync.
    const countBefore = world.record.filter((e) => e.kind === "companion-sync").length;
    where.lucia = { place: "f2", moving: false, y: 3.43 };
    where.tomas = { place: "f5", moving: false, y: 7.18 };
    sync.requestGo("lucia", "dia-market", "Día supermarket", "tomas", clock.simTimeSec + 30);
    sync.requestGo("tomas", "dia-market", "Día supermarket", "lucia", clock.simTimeSec + 35);
    sync.requestGo("tomas", "dia-market", "Día supermarket", "lucia", clock.simTimeSec + 36);
    expect(gone.filter((g) => g === "tomas>dia-market")).toHaveLength(2);
    where.tomas = { moving: true, from: "f5", to: "dia-market", y: 6.5 };
    sync.flush(clock.simTimeSec + 120);
    expect(world.record.filter((e) => e.kind === "companion-sync").length).toBe(countBefore);
  });
});

describe("talking on the way", () => {
  const walk = (relation: EncounterRelation, back: EncounterRelation, where: string, distanceM: number) => {
    const run = flat();
    const near = (id: string, relationTo: EncounterRelation): Whereabouts => ({ moving: true, from: "flat", to: "dia-market", progress: 0.1, nearby: [{ id, where, relation: relationTo, distanceM }] });
    run.where.lucia = near("tomas", relation);
    run.where.tomas = near("lucia", back);
    run.wakes.length = 0;
    run.world.settle(new Map([["lucia", "flat"], ["tomas", "flat"], ["nico", "flat"]]));
    const seen = (id: string) => run.world.wakeInput(id, { reach: [], posts: [], messages: 0 }).people[0]?.at;
    return { ...run, seen };
  };

  it("sees single file on the stairs and side by side on the street", () => {
    const stairs = walk("ahead", "behind", "stairs", 1.2);
    expect([stairs.seen("lucia"), stairs.seen("tomas")]).toEqual(["walking just ahead of you on the stairs", "walking right behind you on the stairs"]);
    expect(stairs.wakes).toContain("lucia:walking with Tomás Vega on the stairs");
    expect(stairs.world.record).toContainEqual(expect.objectContaining({ kind: "encounter", relation: "ahead" }));
    expect(walk("together", "together", "street", 1).seen("lucia")).toBe("walking alongside you on the street");
    expect(["stairs", "hallway", "street"].map((where) => passingPhrase(where))).toEqual(["passing on the stairs", "passing in the hallway", "passing on the street"]);
  });

  it("keeps a conversation going turn after turn while both walk", () => {
    const { world, clock, autonomy } = walk("ahead", "behind", "stairs", 2);
    autonomy.selectWakes(0, new Set());
    let speaker = "lucia", listener = "tomas";
    for (const text of ["Did you bring the list?", "Yes, flour and milk.", "And the bags?", "In my pocket."]) {
      const { heardDetails } = world.speak(speaker, text, "normal");
      expect(heardDetails).toEqual([expect.objectContaining({ agent: listener, band: "clear", text })]);
      expect(world.of(listener).heard.at(-1)?.called).toBe(true);
      clock.simTimeSec += 9;
      expect(autonomy.selectWakes(1, new Set([speaker, "nico"])).map((spec) => spec.id)).toEqual([]);
      expect(autonomy.selectWakes(1, new Set(["nico"])).map((spec) => spec.id)).toContain(listener);
      [speaker, listener] = [listener, speaker];
    }
  });

  it("loses words with real distance", () => {
    const band = (distanceM: number) => walk("behind", "ahead", "street", distanceM).world.speak("lucia", "Wait for me at the corner by the kiosk, please.", "normal").heardDetails[0]?.band;
    expect([band(2), band(6), band(12), band(30)]).toEqual(["clear", "partial", "gist", undefined]);
  });
});
