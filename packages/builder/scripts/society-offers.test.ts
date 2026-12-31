import { recentExperience } from "./society-continuity.ts";
import { expect, it } from "vitest";
import { setup } from "./society-autonomy-fixture.ts";
import { handoffTools } from "./society-handoff.ts";
import { useThing } from "./society-use.ts";

const cup = { id: "first", kind: "goods", label: "cup of coffee", count: 1, use: "drink" } as const;

function coffee(count: number) {
  const { world, where } = setup();
  const act = (id: string) => handoffTools({ world, acted() {}, wake() {} }, id, (params, key) => String(Reflect.get(params, key) ?? ""));
  world.of("lucia").items = [{ ...cup, count }];
  const offers = (to = "diego") => world.wakeInput(to, { reach: [], posts: [], messages: 0 }).people.flatMap(p => p.offers ?? []);
  const drink = () => useThing(world, "lucia", "coffee", "drink", () => {});
  const offer = (to = "diego", item: string = cup.label) => act("lucia").hand({ item, to: "@" + to });
  const take = (id: string, item: string = cup.label) => act(id).take({ item });
  return { world, where, drink, offers, offer, take, act };
}

it("keeps an offered cup available to take and restores the offer choice when a spare remains", () => {
  const { world, offer, take } = coffee(2);
  world.addItem("lucia", { ...cup, id: "second", delivery: { agent: "alma", name: "Alma" } });
  expect(offer()).toContain("hold out");
  const hand = world.targets("lucia").dependent?.["hand.to"]?.options;
  expect(hand?.[cup.label]).toContain("@alma");
  expect(hand?.[cup.label]).not.toContain("@diego");
  expect(hand?.["cup of coffee (for Alma)"]).toContain("@diego");
  expect(world.targets("diego").fields["take.item"]).toContain(cup.label);
  expect(offer()).toContain("already holding");
  expect(take("diego")).toContain("You take");
  expect(world.targets("lucia").dependent?.["hand.to"]).toBeUndefined();
  expect(offer()).toContain("hold out");
});

it("withdraws a cup when drunk, including before a fresh one is poured in the same tick", () => {
  const { world, drink, offers, offer, take } = coffee(1);
  expect(offer()).toContain("hold out");
  expect(offers().join(" ")).toContain("coffee");
  expect(world.targets("diego").fields["take.item"]).toContain(cup.label);
  expect(drink()).toContain("You drink");
  expect(world.offers).toEqual([]);
  expect(recentExperience(world, "lucia", world.minute())).toContain("(not taken)");
  expect(offers()).toEqual([]);
  expect(world.targets("diego").fields["take.item"]).not.toContain(cup.label);
  world.addItem("lucia", { ...cup, id: "second" });
  expect(take("diego")).not.toContain("You take");
  expect(offer()).toContain("hold out");
  expect(take("diego")).toContain("You take");
  expect(world.of("diego").items).toContainEqual({ ...cup, id: "second" });
});

it("keeps an available spare cup and retires competing offers after the last one is taken", () => {
  const { offers, offer, drink, take, world } = coffee(2);
  for (const name of ["diego", "alma"]) expect(offer(name)).toContain("hold out");
  drink();
  expect(offers()).toHaveLength(1);
  expect(take("diego")).toContain("You take");
  expect(offers("alma")).toEqual([]);
  expect(world.offers).toEqual([]);
  expect(take("alma")).not.toContain("You take");
  expect(world.record.filter(e => e.kind === "take")).toHaveLength(1);
});

it("uses the marked cup while the plain one remains on offer", () => {
  const { world, offers, offer, take } = coffee(1);
  world.addItem("lucia", { ...cup, id: "marked", delivery: { agent: "alma", name: "Alma" } });
  expect(offer()).toContain("hold out");
  expect(useThing(world, "lucia", "cup of coffee (for Alma)", "drink", () => {})).toContain("You drink");
  expect(world.of("lucia").items).toEqual([cup]);
  expect(offers()).toHaveLength(1);
  expect(take("diego")).toContain("You take");
});

it("checks the amount after another person takes cash without withdrawing an affordable offer", () => {
  for (const count of [9, 10]) {
    const { world, offers, offer, take } = coffee(1);
    world.addItem("lucia", { id: "bills", kind: "money", label: "cash", count });
    expect(offer("diego", "cash 6")).toContain("hold out");
    expect(offer("alma", "cash 4")).toContain("hold out");
    expect(take("alma", "cash 4")).toContain("You take");
    expect(offers()).toHaveLength(count === 9 ? 0 : 1);
    expect(take("diego", "cash 6").startsWith("You take")).toBe(count === 10);
  }
});

it("presents every currently offered item and updates the same person's remaining offer", () => {
  const { world, offers, offer, take } = coffee(1);
  world.addItem("lucia", { id: "cash", label: "cash", kind: "money", count: 6 });
  offer();
  offer("diego", "cash 6");
  expect(offers().join(" ")).toMatch(/coffee.*cash 6/);
  take("diego");
  expect(offers()).toEqual(["cash 6"]);
});

it("requires both people awake for direct exchange even between clock ticks", () => {
  const { world, where, offer, take, offers } = coffee(1);
  for (const id of ["lucia", "diego"]) world.of(id).spot = "bedroom";
  where.diego = { place: "flat", moving: false, sleeping: true };
  expect(offer()).not.toContain("You hold out");
  expect(world.targets("lucia").fields["hand.to"]).not.toContain("@diego");
  where.diego = { place: "flat", moving: false, sleeping: false };
  expect(offer()).toContain("You hold out");
  where.lucia = { place: "flat", moving: false, sleeping: true };
  expect(offers()).toEqual([]);
  expect(take("diego")).not.toContain("You take");
  expect(world.of("lucia").items).toEqual([cup]);
});
