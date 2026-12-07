import { describe, expect, it } from "vitest";
import type { LiveFrame } from "../../simulation/live/index.ts";
import { buildLiveStateSnapshot } from "./live-snapshot.ts";

const project = {
  id: "amsterdam-jordaan",
  name: "Jordaan, Amsterdam",
  people: [
    { id: "p-anna", name: "Anna" },
    { id: "p-bram", name: "Bram" },
    { id: "p-cora", name: "Cora" },
    { id: "p-daan", name: "Daan" },
    { id: "p-eva", name: "Eva" },
  ] as never[],
};

describe("buildLiveStateSnapshot", () => {
  it("serializes compact rounded JSON, filters parked vehicles and idle agents, and detects a bike + bus + bike lock cluster", () => {
    const previousFrame: LiveFrame = {
      tick: 41,
      loop: 0,
      vehicles: [
        { id: "bike-1", mode: "bicycle", driver: "p-anna", route: "r-canal", progress: 0.41234, at: [10.1234, 0.004, 20.5678, 1.5708], waiting: true },
        { id: "bus-1", mode: "bus", service: "line-1", route: "r-canal", progress: 0.42, at: [10.15, 0.0, 23.15, -1.5708], navigation: "blocked", passengers: ["p-eva"] },
        { id: "bike-2", mode: "bicycle", driver: "p-bram", route: "r-canal", progress: 0.39, at: [10.11, 0.0, 25.9, -1.5708], waiting: true },
        { id: "car-parked", mode: "car", driver: "p-daan", place: "home-1", parking: "bay-1", at: [80.0, 0.0, 80.0, 0.0] },
      ],
      agents: [
        { id: "p-anna", to: "market", vehicleId: "bike-1", at: [10.1234, 0.004, 20.5678, 1.5708] },
        { id: "p-bram", to: "harbor", vehicleId: "bike-2", at: [10.11, 0.0, 25.9, -1.5708] },
        { id: "p-cora", to: "market", place: "bridge", navigation: "crowded", footStage: "walk", awaitingEntry: true, at: [11.256, 0.0, 22.844, 0.5236] },
        { id: "p-daan", place: "home-1", at: [80.0, 0.0, 80.0, 0.0] },
      ],
    };

    const frame: LiveFrame = {
      tick: 42,
      loop: 0,
      vehicles: [
        { id: "bike-1", mode: "bicycle", driver: "p-anna", route: "r-canal", progress: 0.41234, at: [10.1234, 0.004, 20.5678, 1.5708], waiting: true },
        { id: "bus-1", mode: "bus", service: "line-1", route: "r-canal", progress: 0.42, at: [10.15, 0.0, 23.15, -1.5708], navigation: "blocked", passengers: ["p-eva"] },
        { id: "bike-2", mode: "bicycle", driver: "p-bram", route: "r-canal", progress: 0.39, at: [10.11, 0.0, 25.9, -1.5708], waiting: true },
        { id: "car-parked", mode: "car", driver: "p-daan", place: "home-1", parking: "bay-1", at: [80.0, 0.0, 80.0, 0.0] },
        { id: "tram-far", mode: "tram", service: "tram-1", route: "r-north", progress: 0.1256, at: [120.449, 0.0, -40.112, 3.1415] },
      ],
      agents: [
        { id: "p-anna", to: "market", vehicleId: "bike-1", at: [10.1234, 0.004, 20.5678, 1.5708] },
        { id: "p-bram", to: "harbor", vehicleId: "bike-2", at: [10.11, 0.0, 25.9, -1.5708] },
        { id: "p-cora", to: "market", place: "bridge", navigation: "crowded", footStage: "walk", awaitingEntry: true, at: [11.256, 0.0, 22.844, 0.5236] },
        { id: "p-daan", place: "home-1", at: [80.0, 0.0, 80.0, 0.0] },
      ],
    };

    const snapshot = buildLiveStateSnapshot({
      project,
      frame,
      previousFrame,
      minute: 8 * 60 + 15,
      speed: 2,
      running: true,
      followingId: "bus-1",
      selectedId: "p-anna",
    });

    const parsed = JSON.parse(JSON.stringify(snapshot)) as typeof snapshot;

    expect(parsed.project).toEqual({ id: "amsterdam-jordaan", name: "Jordaan, Amsterdam" });
    expect(parsed.clock).toEqual({ tick: 42, time: "08:15", speed: 2, running: true });
    expect(parsed.focus).toEqual({ following: "bus-1", selected: "p-anna" });

    // Parked car excluded; active vehicles kept with rounded poses and progress.
    expect(parsed.vehicles.map((v) => v.id)).toEqual(["bike-1", "bus-1", "bike-2", "tram-far"]);
    const bike1 = parsed.vehicles.find((v) => v.id === "bike-1");
    expect(bike1).toMatchObject({
      mode: "bicycle",
      at: [10.12, 0, 20.57, 1.57],
      progress: 0.412,
      state: "waiting",
      stalled: true,
      riders: ["p-anna"],
    });

    const bus1 = parsed.vehicles.find((v) => v.id === "bus-1");
    expect(bus1).toMatchObject({
      mode: "bus",
      service: "line-1",
      state: "blocked",
      navigation: "blocked",
      stalled: true,
      riders: ["p-eva"],
    });

    // Idle agent (p-daan) excluded; moving/crowded walkers kept.
    expect(parsed.walkers.map((w) => w.id)).toEqual(["p-anna", "p-bram", "p-cora"]);
    const cora = parsed.walkers.find((w) => w.id === "p-cora");
    expect(cora).toMatchObject({
      name: "Cora",
      at: [11.26, 0, 22.84, 0.52],
      navigation: "crowded",
      footStage: "walk",
      awaitingEntry: true,
      stalled: true,
    });

    // Proximity cluster detects bike-1 + bus-1 + bike-2 + unmounted walker p-cora,
    // without duplicating mounted riders p-anna / p-bram or including distant tram-far.
    expect(parsed.clusters).toHaveLength(1);
    const cluster = parsed.clusters[0]!;
    expect(cluster.locked).toBe(true);
    expect(cluster.participants.map((p) => p.id).sort()).toEqual(["bike-1", "bike-2", "bus-1", "p-cora"]);
    expect(cluster.participants.find((p) => p.id === "bus-1")?.heading).toBe(-1.57);
    expect(cluster.pairs.some((pair) => pair.a === "bike-1" && pair.b === "bus-1" && pair.distance < 3)).toBe(true);
    expect(cluster.pairs.some((pair) => pair.a === "bus-1" && pair.b === "bike-2" && pair.distance < 3)).toBe(true);
  });

  it("does not form a false cluster between a lone rider and their own bicycle", () => {
    const frame: LiveFrame = {
      tick: 5,
      loop: 0,
      vehicles: [
        { id: "bike-1", mode: "bicycle", driver: "p-anna", route: "r-1", progress: 0.2, at: [4, 0, 4, 0] },
      ],
      agents: [
        { id: "p-anna", to: "market", vehicleId: "bike-1", at: [4, 0, 4, 0] },
      ],
    };

    const snapshot = buildLiveStateSnapshot({
      project,
      frame,
      minute: 600,
      speed: 1,
      running: true,
    });

    expect(snapshot.vehicles).toHaveLength(1);
    expect(snapshot.walkers).toHaveLength(1);
    expect(snapshot.clusters).toEqual([]);
  });
});
