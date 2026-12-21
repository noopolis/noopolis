import { describe, expect, it } from "vitest";
import { stopFlowTracker } from "./live-stop-flows.ts";
import type { SimEvent } from "./live-types.ts";

const ride = (kind: string, agent: string, stop: string): SimEvent => ({ kind, actor: agent, payload: { agent, service: "line-a", body: "line-a/1", stop } as SimEvent["payload"] });

describe("stopFlowTracker", () => {
  it("counts riders off and on while the vehicle stands at that stop, then forgets them", () => {
    const track = stopFlowTracker();
    const at = { id: "line-a/1", service: "line-a", stop: "centraal" };
    const [first] = track([at], [ride("service.alighted", "a", "centraal"), ride("service.alighted", "b", "centraal"), ride("service.boarded", "c", "centraal")], 122);
    expect(first).toMatchObject({ alighting: 2, boarding: 1, dwellSince: 122 });
    expect(track([at], [], 123)[0]).toMatchObject({ alighting: 2, boarding: 1, dwellSince: 122 });
    expect(track([{ ...at, stop: undefined }], [], 124)[0]).not.toHaveProperty("alighting");
    expect(track([at], [], 130)[0]).not.toHaveProperty("alighting");
  });

  it("keeps the identity of riders at a stop and leaves earlier frames intact", () => {
    const track = stopFlowTracker(true);
    const bus = { id: "line-a/1", stop: "centraal" };
    const [first] = track([bus], [ride("service.alighted", "rider.1", "centraal")], 26);
    const [next] = track([bus], [ride("service.boarded", "rider.2", "centraal")], 27);
    expect(first?.platformRiders).toEqual({ alighting: ["rider.1"], boarding: [] });
    expect(next?.platformRiders).toEqual({ alighting: ["rider.1"], boarding: ["rider.2"] });
    expect(track([{ ...bus, stop: "next" }], [], 28)[0]?.platformRiders).toBeUndefined();
  });
});

it("retains real rail seats across crowded stops, vacancies, replay and departure", () => {
  const track = stopFlowTracker(true, { line: { a: 2, b: 1 } }, id => id === "ada");
  const model = { id: "line-a/1", service: "line", mode: "train", at: [1,2,3,0] };
  const ids = ["ada", ...Array.from({ length: 290 }, (_, i) => "commuter." + i)];
  track([{ ...model, passengers: [] }], [], 618);
  const loaded = track([{ ...model, stop: "a", passengers: ids }], ids.map(id => ride("service.boarded", id, "a")), 619)[0]!;
  expect(loaded.passengers).toEqual(ids); expect(loaded.dwellUntil).toBe(621);
  expect(loaded.railSeats).toHaveLength(17);
  expect(loaded.railSeats).toContain("ada"); expect(loaded.priorRailSeats).toEqual([]);
  const moving = track([{ ...model, passengers: ids }], [], 621)[0]!;
  expect(moving.railSeats).toEqual(loaded.railSeats);
  const gone = loaded.railSeats![3]!, next = ids.filter(id => id !== gone);
  const result = track([{ ...model, stop: "b", passengers: next }], [ride("service.alighted", gone, "b")], 625)[0]!;
  expect(result.priorRailSeats).toEqual(loaded.railSeats);
  expect(result.railSeats).toEqual(loaded.railSeats!.map(id => id === gone ? null : id));
  expect(loaded.railSeats![3]).toBe(gone);
  const second = loaded.railSeats![4]!, remaining = next.filter(id => id !== second);
  track([{ ...model, stop: "b", passengers: remaining }], [ride("service.alighted", second, "b")], 626);
  const leaving = track([{ ...model, passengers: remaining, at: [10,2,3,0] }], [], 627)[0]!;
  expect(leaving.recentExchanges).toHaveLength(1);
  expect(leaving.recentExchanges?.[0]?.alighting).toBe(2);
  expect(leaving.recentExchanges?.[0]?.railSeats).not.toContain(second);
  expect(leaving.recentExchanges?.[0]).toMatchObject({ stop: "b", at: [1,2,3,0], dwellSince: 625, priorRailSeats: loaded.railSeats });
  expect(track([{ ...model, passengers: next }], [], 650)[0]?.recentExchanges).toBeUndefined();
});

it("keeps the same reserved seats and recent exits across summary ticks without passenger manifests", () => {
  const full = stopFlowTracker(), jump = stopFlowTracker();
  const vehicle = { id: "line-a/1", mode: "train", service: "line-a", at: [2,3,4,0] };
  const ids = Array.from({ length: 60 }, (_,i) => "commuter."+i).sort();
  const loaded = [...ids,"julia"].sort();
  const on = (id: string) => ride("service.boarded", id, "a");
  for (const track of [full,jump]) track([{ ...vehicle, passengers: [] }], [], 9);
  const a = full([{ ...vehicle, stop: "a", passengers: loaded }], loaded.map(on).reverse(), 10)[0]!;
  jump([{ ...vehicle, stop: "a" }], loaded.map(on).reverse(), 10);
  full([{ ...vehicle, passengers: loaded }], [], 11); jump([vehicle], [], 11);
  const gone = a.railSeats!.filter((id): id is string => !!id).slice(0,4);
  const remaining = loaded.filter(id => !gone.includes(id));
  const off = gone.map(id => ride("service.alighted",id,"b"));
  full([{ ...vehicle, stop: "b", passengers: remaining }], off, 12); jump([{ ...vehicle, stop: "b" }], off, 12);
  const departure = { ...vehicle, at: [8,3,4,0], passengers: remaining };
  const expected = full([departure], [], 13);
  expect(expected[0]?.recentExchanges).toHaveLength(1);
  expect(jump([departure], [], 13)).toEqual(expected);
});
