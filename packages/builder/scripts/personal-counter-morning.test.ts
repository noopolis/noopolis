import { expect, test } from "vitest";
import { nextPaymentNumber, tillOf } from "@noopolis/model";
import { collectMorning, restoreMorning, sealMorning, settleMorning } from "./personal-morning.ts";
import { saveMarket } from "./society-market-morning.ts";
import { restoreWallets } from "./society-wallets.ts";
import { town } from "./personal-counter-fixture.ts";

const guests = () => [{ id: "c1", name: "Ona Lind", thirst: .7 }];
const noop = () => undefined;

test.each([
  ["asked but unpaid", 35994, 5],
  ["paid on the last tick", 35991, 8],
  ["brewing", 36000, 59],
  ["ready on the counter", 36000, 60],
] as const)("a morning cut keeps the order, payment and cup once when %s", async (phase, start, ticks) => {
  const prior = town(guests(), { start });
  const w = prior.world, total = prior.money();
  await prior.pass(ticks);
  const market = saveMarket(w), paid = phase !== "asked but unpaid";
  const minute = start < 36000 ? 600 : 601;
  expect(w.record.filter(e => e.kind === "say" && e.text === "Flat white, please.")).toHaveLength(1);
  expect(w.record.filter(e => e.kind === "bank")).toHaveLength(Number(paid));
  if (phase === "paid on the last tick") expect(w.record.find(e => e.kind === "bank")?.tick).toBe(ticks);
  expect(market.making).toHaveLength(Number(phase === "brewing"));
  expect(market.left.filter(x => x.item.label === "flat white")).toHaveLength(Number(phase === "ready on the counter"));

  const people = collectMorning(w, prior.runtime.clocks, noop, noop);
  const key = { format: "morning-1", startMinute: minute, scene: "town", input: "test", seed: "town", rule: 56 } as const;
  const morning = JSON.parse(JSON.stringify(sealMorning(key, people, [], undefined, market)));
  const scene = town(guests(), { start: minute * 60, market: morning.market });
  const after = scene.world;
  await restoreWallets(undefined, after, "town", morning.market.nextPayment);
  settleMorning(after, morning, noop, noop);
  restoreMorning(after, scene.runtime.clocks, morning, noop, noop);
  expect(after.of("c1").spot).toBe("counter");
  expect([...after.accounts]).toEqual([...w.accounts]);
  expect(after.of("c1").items).toEqual(w.of("c1").items);
  expect(nextPaymentNumber(after.record)).toBe(nextPaymentNumber(w.record));
  const cup = market.making[0]?.item ?? market.left.find(x => x.item.label === "flat white")?.item;
  if (cup) expect(after.left.filter(x => x.item.id === cup.id).map(x => x.item)).toEqual([cup]);

  await scene.pass(145, () => after.record.some(e => e.kind === "take" && e.item === "flat white"));
  const held = after.of("c1").items.filter(i => i.label === "flat white");
  expect(held).toHaveLength(1);
  if (cup) expect(held[0]?.id).toBe(cup.id);
  await scene.pass(60);
  const entries = [...w.record, ...after.record];
  expect(entries.filter(e => e.kind === "bank").map(e => e.sum)).toEqual([4]);
  expect(entries.filter(e => e.kind === "used" && e.action === "make flat white")).toHaveLength(1);
  expect(entries.filter(e => e.kind === "take" && e.item === "flat white")).toHaveLength(1);
  expect(entries.filter(e => e.kind === "used" && e.action === "drink" && e.agent === "c1")).toHaveLength(1);
  expect(after.left.some(x => x.item.label === "flat white")).toBe(false);
  expect(after.accounts.get(tillOf("p1"))?.balance).toBe(4);
  expect(scene.money()).toBe(total);
});
