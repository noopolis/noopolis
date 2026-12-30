import { describe, expect, it } from "vitest";
import { wakeParts } from "@noopolis/model";
import { loadMindModule } from "./mind-payload.ts";
import { societyModule, type MoltnetMessage } from "./society-payload.ts";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { createAutonomy } from "./society-autonomy.ts";
import { addMemory, resetMemoryBanks } from "./society-memory.ts";
import { holdsForAgent, shopVisibleThings } from "./society-shop-browse.ts";
import { verbTools } from "./society-verbs.ts";
import { createWorld, worldPlace } from "./society-world.ts";
import { detectRouteEncounters } from "./society-encounters.ts";

const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);

function shopFixture(signs: string[] = []) {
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
    { id: "rosa", name: "Rosa Paz", body: "llm", rules: "deterministic", voice: false, home: "home-rosa" },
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
    goPlace: () => {}, board: () => {}, leave: () => {},
    acted: (who, text) => acted.push(who + " " + text),
    said: (who, place, text) => said.push(who + "@" + place + ": " + text),
    wake: (who, why) => { wakes.push(who + ":" + why); autonomy.wake(who, why, 0); },
    onSpot: (who, place, room) => spots.push(who + "@" + place + ":" + room),
    onInspect: (who, mem) => inspected.push(who + "|" + mem),
  }, id);
  const call = async (id: string, verb: string, params: object = {}) =>
    (await tools(id).find((t) => t.name === verb)!.execute("c", params)).content.map((p) => p.text ?? "").join("");
  world.settle(new Map());
  return { clock, where, view, agents, world, autonomy, call, wakes, spots, inspected, said, acted };
}

describe("stairwell encounters and epistemic supermarket browsing", () => {
  it("wakes neighbors on stairwell proximity and lets them speak aloud while passing", async () => {
    const { clock, where, world, autonomy, call, wakes, said } = shopFixture();
    // Detect stairwell proximity between two neighbors in the same apartment block.
    const sameBlock = (a?: string, b?: string) => Boolean(a?.startsWith("home-") && b?.startsWith("home-"));
    const nearMap = detectRouteEncounters([
      { id: "lucia", moving: true, from: "home-vega", to: "dia-market", progress: 0.12 },
      { id: "rosa", moving: true, from: "home-rosa", to: "dia-market", progress: 0.14 },
    ], sameBlock);
    expect(nearMap.get("lucia")).toEqual([{ id: "rosa", where: "stairs" }]);

    // Feed that live proximity into Whereabouts and settle: both get a high-priority attention wake while moving.
    where["lucia"] = { moving: true, from: "home-vega", to: "dia-market", progress: 0.12, nearby: nearMap.get("lucia") };
    where["rosa"] = { moving: true, from: "home-rosa", to: "dia-market", progress: 0.14, nearby: nearMap.get("rosa") };
    wakes.length = 0;
    world.settle(new Map([...world.state].map(([id, st]) => [id, st.place])));
    expect(wakes.some((w) => w.startsWith("lucia:bumped into Rosa Paz"))).toBe(true);
    expect(wakes.some((w) => w.startsWith("rosa:bumped into Lucía Vega"))).toBe(true);

    // Attention wake fires within 5s sim even while `moving === true`.
    clock.simTimeSec += 6;
    const woken = autonomy.selectWakes(1, new Set()).map((a) => a.id);
    expect(woken.length).toBe(1);
    const wake = world.wakeInput("lucia", { reach: [], posts: [], messages: 0 });
    expect(wake.people.some((p) => p.name.includes("Rosa Paz") && p.at === "passing on the stairs")).toBe(true);

    // Speaking aloud while passing delivers speech directly to the passerby.
    const res = await call("lucia", "say", { text: "Morning Rosa, heading to Día?" });
    expect(res).toContain("Within earshot: Rosa Paz.");
    expect(said).toContain("lucia@passing:stairs: Morning Rosa, heading to Día?");
  });

  it("enforces epistemic fog-of-war in supermarkets, moved-shelf discovery, basket picking, checkout payment, and Mneme spatial recall", async () => {
    resetMemoryBanks();
    const { agents, world, autonomy, call, spots, inspected } = shopFixture();
    await addMemory(mind, "lucia", "Last week at Día supermarket, flour and noodles were together in aisle 1 and milk was in the dairy cold case.");

    // On entering Día, Lucía does NOT see the checkout till menu or shelf prices; she sees only overhead section signs + her old Mneme memory.
    const entry = world.wakeInput("lucia", { reach: [], posts: [], messages: 0 });
    expect(entry.things.some((t) => /checkout till:/i.test(t))).toBe(false);
    expect(entry.spots).toEqual(expect.arrayContaining(["produce", "dairy cold case", "aisle 1", "aisle 2", "bakery", "checkout"]));
    const entryParts = wakeParts(entry);
    await autonomy.enrichWake(agents[0]!, entryParts, "", "");
    expect(entryParts.news.some((n) => n.includes("Comes to mind:") && n.includes("aisle 1"))).toBe(true);

    // She walks to aisle 1 recalling her old memory: emits 3D spot, discovers flour is NOT there!
    const a1 = await call("lucia", "go", { to: "aisle 1" });
    expect(spots).toContain("lucia@dia-market:aisle 1");
    expect(a1).toContain("Marolio noodles ($58)");
    expect(inspected).toEqual([]);
    expect(a1).not.toContain("flour");
    expect(await call("lucia", "take", { item: "flour" })).toContain("no flour on the shelves here in aisle 1");

    // She checks aisle 2 and discovers Pureza flour moved from aisle 1 (+ empty alcohol gel slot) and puts it in her basket.
    const a2 = await call("lucia", "go", { to: "aisle 2" });
    expect(a2).toContain("Pureza 0000 flour ($48, limit 1, shelf tag: moved from aisle 1)");
    expect(a2).toContain("alcohol gel (out of stock");
    expect(inspected.some((m) => m.includes("aisle 2") && m.includes("Pureza 0000 flour"))).toBe(true);
    expect(await call("lucia", "take", { item: "flour" })).toContain("Pureza 0000 flour ($48) in your basket (basket total: $48)");
    // Rationing limit 1 flour enforced.
    expect(await call("lucia", "take", { item: "flour" })).toContain("Store rationing limit: at most 1 flour");

    // In dairy cold case, generic "milk" prompts to pick a brand; specific brand goes in basket.
    await call("lucia", "go", { to: "dairy cold case" });
    expect(await call("lucia", "take", { item: "milk" })).toContain("La Serenísima whole milk ($62) or Día house milk ($54)");
    expect(await call("lucia", "take", { item: "La Serenísima whole milk" })).toContain("basket total: $110");

    expect(await call("lucia", "go", { to: "the street" })).toContain("unpaid items in your basket ($110)");
    expect(await call("lucia", "leave")).toContain("unpaid items in your basket ($110)");
    expect(await call("lucia", "hand", { item: "La Serenísima whole milk", to: "shelf" })).toBe("You put La Serenísima whole milk back on the shelf.");
    expect(await call("lucia", "take", { item: "Día house milk" })).toContain("basket total: $102");

    await call("lucia", "go", { to: "checkout" });
    const atTill = world.wakeInput("lucia", { reach: [], posts: [], messages: 0 });
    expect(atTill.things.some((t) => t.includes("pay basket by debit card ($102)"))).toBe(true);
    const paid = await call("lucia", "use", { thing: "checkout till", action: "pay basket by debit card" });
    expect(paid).toBe("Paid $102 by debit card. You now hold: Pureza 0000 flour, Día house milk.");
    expect(world.accounts.get("lucia")?.balance).toBe(898);
    expect(world.accounts.get("place:dia-market")?.balance).toBe(25102);
  });
});

const extra = { reach: [], posts: [], messages: 0 };
const milk = "La Serenísima whole milk";

describe("physical groceries and reservations", () => {
  it("stocks produce and dairy and blocks direct machine purchases everywhere", async () => {
    const { world, call } = shopFixture();
    const floor = world.shopFloor(world.placeOf("lucia"))!;
    expect(floor.sections.find((s) => s.id === "produce")?.items).toContainEqual(expect.objectContaining({ id: "onions", stock: 10, price: 65 }));
    expect(floor.sections.find((s) => s.id === "dairy")?.items).toContainEqual(expect.objectContaining({ id: "eggs", stock: 8, price: 110 }));
    for (const spot of ["produce", "checkout"]) {
      await call("lucia", "go", { to: spot });
      const raw = ["checkout till: buy flour", "bell: ring"];
      for (const staff of [true, false]) {
        const visible = shopVisibleThings(floor, "lucia", spot, staff, raw);
        expect(visible).toContain("bell: ring");
        expect(visible.join()).not.toContain("buy flour");
      }
      expect(JSON.stringify(world.targets("lucia"))).not.toContain("buy flour");
      for (const thing of ["checkout till", "register", "till"]) {
        expect(await call("lucia", "use", { thing, action: "buy flour" })).toBe("Pick items from the aisles first, then pay your basket at checkout.");
      }
    }
    expect(world.wakeInput("lucia", extra).things[0]).toContain("basket empty");
    expect(world.accounts.get("lucia")?.balance).toBe(1000);
  });

  it("keeps posted stock behind the till even with an empty shelf and restores a returned hold", async () => {
    const { world, call } = shopFixture(["Reserved alcohol gel for Lucía"]);
    const floor = world.shopFloor(world.placeOf("lucia"))!;
    const [hold] = holdsForAgent(floor, "Lucia Vega");
    expect(hold?.item.stock).toBe(0);
    await call("nico", "use", { thing: "checkout till", action: "set aside alcohol gel for Rosa" });
    expect(floor.holds).toHaveLength(1);
    await call("lucia", "go", { to: "checkout" });
    await call("lucia", "take", { item: "reserved alcohol gel" });
    expect(hold?.collected).toBe(true);
    await call("lucia", "hand", { item: "alcohol gel", to: "shelf" });
    expect(hold?.collected).toBe(false);
    expect(hold?.item.stock).toBe(0);
  });

  it.each(["use", "take", "take by label"])("collects a signed hold via %s without consuming the household ration", async (method) => {
    const { world, call, where } = shopFixture(["Behind the till: reserved La Serenisima whole milk for Lucia Vega (for a neighbor)."]);
    const floor = world.shopFloor(world.placeOf("lucia"))!;
    const [hold] = holdsForAgent(floor, "Lucía Vega");
    expect(hold).toMatchObject({ note: "for a neighbor", item: { label: milk, stock: 7 } });
    expect(holdsForAgent(floor, "Lucía Torres")).toEqual([]);
    const collect = () => method === "use"
      ? call("lucia", "use", { thing: "checkout till", action: "collect reserved milk" })
      : call("lucia", "take", { item: method === "take" ? "reserved milk" : milk });
    if (method === "use") expect(await collect()).toContain("Go to the checkout");
    await call("lucia", "go", { to: "checkout" });
    expect(world.wakeInput("lucia", extra).things[0]).toContain("collect reserved " + milk + " (for a neighbor) ($62)");
    expect(await collect()).toContain(milk);
    expect(world.record).toContainEqual(expect.objectContaining({ kind: "pick", reserved: true, section: "checkout" }));
    expect(holdsForAgent(floor, "Lucía Vega")).toEqual([]);
    expect(hold!.item.stock).toBe(7);
    await call("lucia", "go", { to: "dairy" });
    for (let i = 0; i < 2; i++) expect(await call("lucia", "take", { item: milk })).toContain("basket total");
    expect(await call("lucia", "take", { item: milk })).toContain("rationing limit");
    expect(hold!.item.stock).toBe(5);
    where.lucia = { place: "home-vega", moving: false };
    world.settle(new Map([["lucia", "dia-market"]]));
    expect(hold!.item.stock).toBe(7);
    expect(holdsForAgent(floor, "Lucía Vega")).toEqual([hold]);
    expect(floor.baskets.has("lucia")).toBe(false);
  });

  it("lets staff reserve by first name and charges for a hold even after two shelf picks", async () => {
    const { world, call } = shopFixture();
    const floor = world.shopFloor(world.placeOf("lucia"))!;
    await call("lucia", "go", { to: "dairy" });
    for (let i = 0; i < 2; i++) await call("lucia", "take", { item: milk });
    expect(await call("nico", "use", { thing: "checkout till", action: "set aside milk for Lucia" })).toContain("You set aside");
    expect(world.wakeInput("nico", extra).things).toContain("behind till (reserved): " + milk + " for Lucia");
    await call("lucia", "go", { to: "checkout" });
    expect(await call("lucia", "take", { item: "reserved" })).toContain(milk);
    expect(await call("lucia", "use", { thing: "checkout till", action: "pay basket by debit card" })).toContain("Paid $186");
    expect(floor.holds[0]?.item.stock).toBe(5);
    expect(holdsForAgent(floor, "Lucía Vega")).toEqual([]);
  });
});

describe("shared kitchen", () => {
  it("shares heat for fifteen minutes without resetting the timer when pouring", async () => {
    const { world, where, call, clock } = shopFixture();
    for (const id of ["lucia", "nico"]) {
      where[id] = { place: "home-vega", moving: false };
      await call(id, "go", { to: "kitchen" });
    }
    await call("lucia", "use", { thing: "kettle", action: "make mate" });
    expect(world.homeProps.kettleNote("home-rosa", clock.minute)).toBeUndefined();
    expect(world.homeProps.kettleNote("home-vega", clock.minute)).toContain("just made mate");
    clock.minute += 2;
    const things = world.wakeInput("nico", extra).things.join();
    expect(things).toContain("kettle (hot — Lucía Vega made mate 2m ago): pour cup");
    expect(things).not.toContain("boil water");
    for (const action of ["pour", "pour cup", "pour mate"]) {
      expect(await call("nico", "use", { thing: "kettle", action })).toBe("You pour cup at the kettle.");
    }
    for (const action of ["pour coffee", "pour tea"]) {
      expect(await call("nico", "use", { thing: "kettle", action })).toContain("The kettle has mate");
    }
    expect(world.homeProps.kettleNote("home-vega", clock.minute + 13)).toContain("15m ago");
    expect(world.homeProps.kettleNote("home-vega", clock.minute + 14)).toBeUndefined();
    expect(await call("lucia", "take", { item: "mate" })).toContain("pour cup");
    expect(world.of("lucia").items.some(i => i.label === "cup of mate" && i.use === "drink")).toBe(true);
    expect(await call("lucia", "use", { thing: "kettle", action: "pour cup" })).toContain("no hot drink");
    expect(await call("lucia", "hand", { item: "mate", to: "@nico" })).toContain("hold out");
    expect(await call("nico", "take", { item: "mate" })).toContain("from Lucía");
    expect(world.record.filter(e => e.kind === "take").at(-1)?.transferId).toBe(world.record.find(e => e.kind === "hand")?.transferId);
  });

  it("gates unpacking on carried goods in perception, grammar and execution", async () => {
    const { world, where, call } = shopFixture();
    where.lucia = { place: "home-vega", moving: false };
    await call("lucia", "go", { to: "kitchen" });
    const unpack = () => call("lucia", "use", { thing: "table", action: "unpack groceries" });
    const actions = () => world.targets("lucia").dependent?.["use.action"]?.options.table;
    expect(world.wakeInput("lucia", extra).things.join()).not.toContain("unpack groceries");
    expect(actions()).not.toContain("unpack groceries");
    expect(await unpack()).toBe("You aren't carrying any groceries to unpack.");
    world.addItem("lucia", world.madeItem({ label: "eggs", kind: "goods" }, "eggs"));
    expect(world.wakeInput("lucia", extra).things.join()).toContain("unpack groceries");
    expect(actions()).toContain("unpack groceries");
    expect(await unpack()).toBe("You unpack your groceries into the kitchen.");
  });
});

describe("supermarket aisle acoustics", () => {
  it("keeps same-aisle and entrance-to-checkout speech clear, adjacent aisles partial, and cross-store talk gist", async () => {
    const { world, where, call, wakes } = shopFixture();
    where.rosa = { place: "dia-market", moving: false };
    world.settle(new Map([...world.state].map(([id, st]) => [id, st.place])));
    // Lucía and Rosa in aisle 2 hear each other clearly; Nico at checkout hears only partial/gist depending on distance.
    await call("lucia", "go", { to: "aisle 2" });
    await call("rosa", "go", { to: "aisle 2" });
    wakes.length = 0;
    const sameAisle = world.speak("lucia", "Found the flour over here.", "normal");
    expect(sameAisle.heardDetails.find((h) => h.agent === "rosa")?.band).toBe("clear");
    expect(sameAisle.heardDetails.find((h) => h.agent === "nico")?.band).toBe("partial");
    expect(wakes).toContain("rosa:heard");
    expect(wakes).not.toContain("nico:heard");

    // Across the store (produce vs checkout), normal speech attenuates to gist and does not spam wakes; shouting reaches clearly.
    await call("lucia", "go", { to: "produce" });
    wakes.length = 0;
    const farNormal = world.speak("nico", "Next in line please.", "normal");
    expect(farNormal.heardDetails.find((h) => h.agent === "lucia")?.band).toBe("gist");
    expect(wakes).not.toContain("lucia:heard");
    const farShout = world.speak("nico", "Lucía, your milk is behind the till!", "shout");
    expect(farShout.heardDetails.find((h) => h.agent === "lucia")?.band).toBe("clear");
    expect(wakes.some((w) => w.startsWith("lucia:called"))).toBe(true);

    // Entrance to checkout is right next to the till -> clear greeting.
    world.of("rosa").spot = "entrance";
    const greet = world.speak("nico", "Morning Rosa.", "normal");
    expect(greet.heardDetails.find((h) => h.agent === "rosa")?.band).toBe("clear");
  });

  it("lets staff release a reserved item behind the till to a proxy customer at checkout", async () => {
    const { world, where, call } = shopFixture(["Behind the till: reserved La Serenisima whole milk for Lucia Vega (for Rosa)."]);
    where.rosa = { place: "dia-market", moving: false };
    world.settle(new Map([...world.state].map(([id, st]) => [id, st.place])));
    await call("rosa", "go", { to: "checkout" });
    expect(await call("nico", "use", { thing: "checkout till", action: "release reserved bread to Rosa" })).toContain("No matching reserved item");
    const released = await call("nico", "use", { thing: "checkout till", action: "release reserved milk to Rosa" });
    expect(released).toContain("You hand reserved La Serenísima whole milk to Rosa Paz at checkout ($62 basket total)");
    expect(world.of("rosa").notes.at(-1)).toContain("handed you the reserved La Serenísima whole milk");
    expect(holdsForAgent(world.shopFloor(world.placeOf("nico"))!, "Lucía Vega")).toEqual([]);
  });
});

it("keeps room walks timed across calls and transfers a branded grocery by short name", async () => {
  const { clock, where, call, world } = shopFixture();
  for (const id of ["lucia", "rosa"]) where[id] = { moving: false, place: "home-vega" };
  world.settle(new Map());
  world.of("rosa").spot = "sofa";
  await call("lucia", "go", { to: "bathroom" });
  clock.simTimeSec += 9;
  expect(await call("lucia", "go", { to: "kitchen" })).toContain("still walking");
  clock.simTimeSec++;
  await call("lucia", "go", { to: "sewing table" });
  expect(world.roomOf("lucia")).toBe("living room");
  clock.simTimeSec += 10;
  world.addItem("lucia", { id: "bag", label: "Pureza 0000 flour", kind: "goods", count: 1 });
  expect(await call("lucia", "hand", { item: "Flour", to: "Rosa" })).toContain("hold out");
  expect(await call("rosa", "take", { item: "flour" })).toContain("Pureza");
  expect(world.of("lucia").items.some(item => item.id === "bag")).toBe(false);
  expect(world.of("rosa").items.filter(item => item.id === "bag")).toHaveLength(1);
});

it("keeps companions in earshot on a shared route without live proximity samples", async () => {
  const { where, world, call } = shopFixture();
  where["lucia"] = { moving: true, to: "dia-market", nearby: [] };
  world.walkWith("lucia", "dia-market", ["rosa"]);
  expect(await call("lucia", "say", { text: "Ready?" })).toContain("Rosa");
});

it("lets the resident see and collect an exact doorway deposit from the same room, once", async () => {
  const { world, where, call } = shopFixture();
  where["lucia"] = { place: "home-rosa", moving: false };
  where["rosa"] = { place: "home-rosa", moving: false };
  world.of("lucia").spot = "doorway";
  world.of("rosa").spot = "bedroom";
  const milk = { id: "test", kind: "goods" as const, count: 1, label: "Whole milk" };
  world.addItem("lucia", milk);
  expect(await call("lucia", "hand", { item: "milk", to: "door" })).toContain("at the doorway");
  expect(world.targets("rosa").fields["take.item"]).not.toContain("Whole milk");
  expect(await call("rosa", "take", { item: "milk" })).toContain("Nothing like");
  world.of("rosa").spot = "living room";
  expect(world.wakeInput("rosa", { reach: [], posts: [], messages: 0 }).things.join(" ")).toContain("Whole milk at the doorway");
  expect(world.targets("rosa").fields["take.item"]).toContain("Whole milk");
  expect(await call("rosa", "take", { item: "milk" })).toContain("You take the Whole milk");
  const deposit = world.record.find(e => e.kind === "leave-item");
  expect(deposit?.transferId).toBeTruthy();
  expect(world.record.find(e => e.kind === "take")?.transferId).toBe(deposit?.transferId);
  expect(await call("rosa", "take", { item: "milk" })).toContain("Nothing like");
  expect(world.of("rosa").items.filter(item => item.label === milk.label)).toHaveLength(1);
});
it("settles a cash purchase after an unbanked shopper’s card is declined", async () => {
  const { world, call } = shopFixture(); world.accounts.delete("lucia");
  world.addItem("lucia", { id: "cash", kind: "money", label: "cash", count: 50 });
  await call("lucia", "go", { to: "aisle 2" });
  expect(await call("lucia", "take", { item: "flour" })).toContain("basket total: $48");
  await call("lucia", "go", { to: "checkout" });
  expect(await call("lucia", "use", { thing: "checkout till", action: "pay basket by debit card" })).toContain("no bank account");
  expect(await call("lucia", "use", { thing: "checkout till", action: "pay basket in cash" })).toContain("Paid $48 in cash");
  expect(world.of("lucia").items.find(i => i.label === "cash")?.count).toBe(2);
  expect(world.accounts.has("lucia")).toBe(false);
  expect(world.record.filter(e => e.kind === "bank")).toMatchObject([{ agent: "lucia", sum: 48, from: "cash", basketVersion: 1, goods: [{ label: "Pureza 0000 flour", count: 1, unitPrice: 48, reserved: false }] }]);
});
