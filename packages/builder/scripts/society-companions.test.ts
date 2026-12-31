import { describe, expect, it } from "vitest";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { createAutonomy } from "./society-autonomy.ts";
import { clockSec, createCompanionSync, holdNote, parseCompanionGo } from "./society-companions.ts";
import { passingPhrase, type EncounterRelation } from "./society-encounters.ts";
import { loadMindModule } from "./mind-payload.ts";
import { startSociety, type SocietyEvent } from "./society-mind.ts";
import { societyModule } from "./society-payload.ts";
import { turnOutcome } from "./society-turn-evidence.ts";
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
      followTarget: sync.followTarget,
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
    expect(parseCompanionGo(raw, who)).toEqual({ placeQuery, ...(companionId && { companionId, companionIds: [companionId] }) });
  });

  it.each([
    ["Día supermarket with @tomas and @alma", "Día supermarket", ["tomas", "alma"]],
    ["with @tomas, @ines and @mara", "", ["tomas", "ines", "mara"]],
    ["Día supermarket together with Tomas, @ines, and Mara.", "Día supermarket", ["tomas", "ines", "mara"]],
    ["@tomas & @alma", "", ["tomas", "alma"]],
    ["Room with a view with @alma, @alma and @ines", "Room with a view", ["alma", "ines"]],
    ["Room with a view and @tomas", "Room with a view and @tomas", []],
    ["Día supermarket with @tomas and the dog", "Día supermarket with @tomas and the dog", []],
  ])("reads the group in %s", (raw, placeQuery, companionIds) => {
    const known = (name: string): string | undefined => ["tomas", "alma", "ines", "mara"].find((id) => id === name.toLowerCase().replace(/^@/, ""));
    expect(parseCompanionGo(raw, known)).toEqual({ placeQuery, ...(companionIds.length && { companionId: companionIds[0], companionIds }) });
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

  it("alerts a waiting person without changing the other walker’s decision to go alone", async () => {
    for (const waiting of ["@tomas", "Tomás to be ready"]) {
      const { go, gone, wakes } = flat();
      await go("lucia", waiting, "wait");
      await go("tomas", "Día supermarket");
      expect(gone).toEqual(["tomas>dia-market"]);
      expect(wakes).toContain("lucia:Tomás Vega is heading out to Día supermarket");
      await go("lucia", "Día supermarket");
      expect(gone).toEqual(["tomas>dia-market", "lucia>dia-market"]);
    }
  });

  it("waits by the door for a companion with no trip yet, and goes alone when nobody is asked", async () => {
    const { go, gone, world } = flat();
    expect(await go("lucia", "with @tomas")).toBe("You wait by the door to walk with Tomás Vega.");
    expect(world.of("lucia").waitingFor).toBe("@tomas");
    const events = world.record.filter(e => e.agent === "lucia");
    expect(events.at(-1)).toMatchObject({ kind: "verb", verb: "go", effect: "wait", ok: true });
    expect(turnOutcome(events, "")).toBe("wait");
    await go("nico", "Room with a view");
    expect(turnOutcome(world.record.filter(e => e.agent === "nico"), "")).toBe("acted");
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
    expect(acts.map((act) => act.go && "with" in act.go && act.go.with)).toEqual([["tomas"], ["lucia"]]);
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

    expect([sync.followTarget("tomas", "lucia"), sync.followTarget("tomas", "nico")]).toEqual(["dia-market", undefined]);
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

describe("setting out as a group", () => {
  const PEOPLE = { alma: "Alma Ruiz", diego: "Diego Ruiz", lucia: "Lucía Vega", mara: "Mara Paz" };
  const FLOORS = [2, 5].map((floor) => ({ id: "f" + floor, name: "Floor " + floor, kind: "home" as const, building: "palacio" }));

  /** Four neighbours of one building, each on a floor, and every go sent out with who it was sent with. */
  function block(homes: Partial<Record<keyof typeof PEOPLE, Whereabouts>> = {}) {
    const where: Record<string, Whereabouts> = Object.fromEntries(Object.keys(PEOPLE).map((id) => [id, { place: "f2", moving: false }]));
    Object.assign(where, homes);
    const view: WorldView = { time: "09:00", minute: 540, day: 0, places: [...FLOORS, DIA], where: (id) => where[id] ?? { moving: false } };
    const agents = Object.entries(PEOPLE).map(([id, name]): AgentMindSpec => ({ id, name, body: "llm", rules: "deterministic", voice: false, home: "f2" }));
    const gone: [string, readonly string[] | undefined][] = [], wakes: string[] = [];
    const world = createWorld({ seed: "group", agents, view, places: view.places.map((place) => worldPlace(place)), wake: () => {} });
    const sync = createCompanionSync({ world, view, wake: (id, why) => wakes.push(id + ":" + why), dispatchGo: (id, _to, _atOnce, withIds) => gone.push([id, withIds]) });
    world.settle(new Map());
    const go = (id: string, withIds: string | string[] | undefined, at: number) => sync.requestGo(id, "dia-market", DIA.name, withIds, at);
    return { where, world, sync, gone, wakes, go };
  }

  it("does not treat a trip to the same place as accepting the invitation", () => {
    const { go, gone, sync, world } = block();
    go("lucia", "diego", 100);
    sync.onTurnStart("diego");
    go("diego", undefined, 104);
    sync.onTurnDone("diego", "dia-market");
    expect(gone).toEqual([["diego", undefined], ["lucia", undefined]]);
    expect(world.record.some(e => e.kind === "companion-sync")).toBe(false);
  });

  it("excludes a solo departure even if the last guest joins before that turn finishes", () => {
    const { go, gone, sync } = block();
    go("lucia", ["diego", "alma"], 100);
    sync.onTurnStart("alma");
    go("alma", undefined, 103);
    go("diego", "lucia", 104);
    sync.onTurnDone("alma", "dia-market");
    expect(gone).toEqual([["alma", undefined], ["lucia", ["diego"]], ["diego", ["lucia"]]]);
  });

  it("keeps separate invitations to the same destination independent", () => {
    const { go, gone, sync } = block();
    go("lucia", "diego", 100);
    sync.onTurnStart("diego");
    go("diego", "mara", 104);
    sync.onTurnDone("diego", undefined);
    expect(gone).toEqual([["lucia", undefined]]);
    go("mara", "diego", 106);
    expect(gone.slice(1)).toEqual([["diego", ["mara"]], ["mara", ["diego"]]]);
  });

  it("an unrelated invitation cannot collect two people waiting for someone else", () => {
    const { go, gone, sync } = block();
    go("lucia", "alma", 100);
    go("diego", "lucia", 101);
    go("alma", "lucia", 102);
    sync.flush(120);
    expect(new Map(gone)).toEqual(new Map([["diego", undefined], ["lucia", ["alma"]], ["alma", ["lucia"]]]));
  });

  it("waits for all three, then sends them off at once, each with the other two", () => {
    const { go, gone, sync, wakes, world } = block();
    const held = go("lucia", ["diego", "alma"], 100);
    expect(holdNote(held, DIA.name, world.nameOf)).toBe("You wait a moment at the door for Diego Ruiz and Alma Ruiz, then head to Día supermarket.");
    expect(wakes).toEqual(["diego:Lucía Vega is heading out to Día supermarket with you and Alma Ruiz", "alma:Lucía Vega is heading out to Día supermarket with you and Diego Ruiz"]);
    sync.onTurnStart("diego");
    expect(go("diego", "lucia", 104)).toMatchObject({ held: true, withIds: ["alma"] });
    sync.onTurnDone("diego", undefined);
    expect(gone).toEqual([]);
    expect(go("alma", ["lucia"], 108)).toMatchObject({ held: false, synced: true });
    expect(gone).toEqual([["lucia", ["alma", "diego"]], ["diego", ["alma", "lucia"]], ["alma", ["diego", "lucia"]]]);
    expect(world.record.filter((entry) => entry.kind === "companion-sync")).toEqual([expect.objectContaining({ agents: ["lucia", "diego", "alma"], to: "dia-market" })]);
  });

  it("grows to four when someone who joins names one more, and asks nobody twice", () => {
    const { go, gone, wakes } = block();
    go("lucia", ["diego"], 100);
    expect(go("diego", ["lucia", "alma", "mara"], 110)).toMatchObject({ held: true, withIds: ["alma", "mara"] });
    expect(go("alma", ["lucia", "diego", "mara"], 116)).toMatchObject({ held: true, withIds: ["mara"] });
    expect(wakes.map((why) => why.split(":")[0])).toEqual(["diego", "alma", "mara"]);
    go("mara", "alma", 120);
    expect(gone.map(([id]) => id).sort()).toEqual(["alma", "diego", "lucia", "mara"]);
    for (const [id, withIds] of gone) expect(withIds).toEqual(Object.keys(PEOPLE).filter((other) => other !== id));
  });

  it("goes with whoever came when one declines, runs out of time or is no longer waited for", () => {
    const endings: ((run: ReturnType<typeof block>) => void)[] = [
      ({ sync }) => { sync.onTurnStart("alma"); sync.onTurnDone("alma", undefined); },
      ({ sync }) => { sync.flush(115); },
      ({ go }) => { go("lucia", undefined, 108); },
    ];
    for (const end of endings) {
      const run = block();
      run.go("lucia", ["diego", "alma"], 100);
      run.go("diego", "lucia", 104);
      end(run);
      expect(new Map(run.gone)).toEqual(new Map([["lucia", ["diego"]], ["diego", ["lucia"]]]));
      run.go("alma", ["lucia", "diego"], 116);
      expect(run.gone.at(-1)).toEqual(["alma", ["diego", "lucia"]]);
    }
  });

  it("tells a lone walker's trip apart: nobody is named when nobody comes", () => {
    const { go, gone, sync } = block();
    go("lucia", ["diego", "alma"], 100);
    sync.flush(115);
    expect(gone).toEqual([["lucia", undefined]]);
  });

  it("starts down from the top floor and picks the others up on their landing", () => {
    const { go, gone, sync, where, wakes } = block({ lucia: { place: "f5", moving: false, y: 7.2 }, diego: { place: "f2", moving: false, y: 3.4 }, alma: { place: "f2", moving: false, y: 3.4 }, mara: { place: "f5", moving: false, y: 7.2 } });
    go("lucia", ["mara", "diego"], 100);
    expect(wakes).toContain("diego:Lucía Vega is heading downstairs to Día supermarket with you and Mara Paz");
    go("diego", "lucia", 103);
    expect(gone).toEqual([]);
    go("mara", "lucia", 106);
    expect(gone).toEqual([["lucia", ["diego", "mara"]], ["mara", ["diego", "lucia"]]]);
    for (const id of ["lucia", "mara"]) where[id] = { moving: true, from: "f5", to: "dia-market", y: 4.2 };
    sync.flush(115);
    expect(gone.at(-1)).toEqual(["diego", ["lucia", "mara"]]);

    const down = block({ lucia: { place: "f5", moving: false, y: 7.2 }, diego: { place: "f2", moving: false, y: 3.4 }, alma: { place: "f2", moving: false, y: 3.4 } });
    expect(down.go("lucia", ["diego", "alma"], 100).held).toBe(false);
    expect(down.gone).toEqual([["lucia", ["alma", "diego"]]]);
    expect(down.wakes[0]).toBe("diego:Lucía Vega is heading downstairs to Día supermarket to walk with you and Alma Ruiz");
    expect(wakes).toHaveLength(2);
  });

  it("keeps an already-walking companion in with when a waiting pair departs", () => {
    const { go, gone } = block({ alma: { moving: true, from: "f2", to: "dia-market" } });
    go("lucia", "diego", 100);
    go("diego", ["lucia", "alma"], 104);
    expect(new Map(gone)).toEqual(new Map([["lucia", ["alma", "diego"]], ["diego", ["alma", "lucia"]]]));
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

  it("logs the street once two on the stairs reach it, and wakes them again only when they had parted a while", () => {
    const run = walk("ahead", "behind", "stairs", 1.2);
    const minute = (at: number, spot: string) => {
      Object.assign(run.view, { minute: at });
      for (const [id, other] of [["lucia", "tomas"], ["tomas", "lucia"]] as const) run.where[id] = { ...run.where[id]!, nearby: [{ id: other, where: spot, relation: "together", distanceM: 1 }] };
      run.wakes.length = 0;
      run.world.settle(new Map());
      return [run.world.record.filter((entry) => entry.kind === "encounter").map((entry) => entry["where"]), run.wakes.filter((why) => why.includes("walking with")).length];
    };
    expect(minute(541, "street")).toEqual([["stairs", "street"], 0]);
    expect(minute(542, "street")).toEqual([["stairs", "street"], 0]);
    expect(minute(543, "hallway")).toEqual([["stairs", "street", "hallway"], 2]);
  });

  it("keeps a conversation going turn after turn while both walk", () => {
    const { world, clock, autonomy } = walk("ahead", "behind", "stairs", 2);
    autonomy.selectWakes(0, new Set());
    let speaker = "lucia", listener = "tomas";
    for (const text of ["Did you bring the list?", "Yes, flour and milk.", "And the bags?", "In my pocket."]) {
      const { heardDetails } = world.speak(speaker, text, "normal");
      expect(heardDetails).toEqual([expect.objectContaining({ agent: listener, band: "clear", text })]);
      expect(world.of(listener).heard.at(-1)?.text).not.toBe(text);
      clock.simTimeSec += 14;
      expect(autonomy.selectWakes(1, new Set([speaker, "nico"])).map((spec) => spec.id)).toEqual([]);
      expect(autonomy.selectWakes(1, new Set(["nico"])).map((spec) => spec.id)).toContain(listener);
      expect(world.of(listener).heard.at(-1)).toMatchObject({ called: true, text });
      [speaker, listener] = [listener, speaker];
    }
  });

  it("loses words with real distance", () => {
    const band = (distanceM: number) => walk("behind", "ahead", "street", distanceM).world.speak("lucia", "Wait for me at the corner by the kiosk, please.", "normal").heardDetails[0]?.band;
    expect([band(2), band(6), band(12), band(30)]).toEqual(["clear", "partial", "gist", undefined]);
  });
});
