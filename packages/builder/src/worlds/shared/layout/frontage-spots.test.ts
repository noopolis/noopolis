import assert from "node:assert/strict";
import { test } from "vitest";

import { clearMindHomeSpots, noteMindControlled } from "./mind-home-spots.ts";
import type { Team } from "@noopolis/model";
import { applyFrontage, frontageOpen, streetFaceSpots, terraceCrowd, terraceShare } from "./frontage-spots.ts";

const building = { entrance: [0, 0.08, 0] as [number, number, number] };
const group = {
  frontage: {
    window: { tone: "red-light", from: "11:00", to: "03:00", slots: 2 },
    terrace: { seats: 4, from: "16:00", to: "01:00" },
  },
} as unknown as Team;
const site = { id: "bar", members: [{ id: "host" }], building, group };
const places = new Map([["bar", site]]);

test("an opening window never displaces a mind-controlled resident from the interior", ({ onTestFinished }) => {
  onTestFinished(() => { clearMindHomeSpots(); });
  noteMindControlled(["host"]);
  const agents = [{ id: "host", moving: false, place: "bar" }];
  const poses = [{ id: "host", inside: { id: "bar" }, offstage: false }];
  const claimed = new Set<string>();
  const result = applyFrontage(poses, agents, places, 22 * 60, undefined, false,
    [{ id: "win.staff", at: [0, 1, 0], heading: 0 }], claimed);
  assert.deepEqual(result, poses);
  assert.equal(claimed.size, 0);
});

test("window staff are on view at night and indoors in the morning", () => {
  assert.equal(frontageOpen(22 * 60, "11:00", "03:00"), true);
  assert.equal(frontageOpen(10 * 60, "11:00", "03:00"), false);
  const agents = [
    { id: "host", moving: false, place: "bar" },
    { id: "guest", moving: false, place: "bar" },
  ];
  const poses = agents.map((agent) => ({ id: agent.id, inside: { id: "bar" }, offstage: false }));
  const night = applyFrontage(poses, agents, places, 22 * 60, { rain: 0, temperature: 20 }, true);
  const morning = applyFrontage(poses, agents, places, 10 * 60, { rain: 0, temperature: 20 }, true);
  const host = night.find((pose) => pose.id === "host");
  assert.equal(host?.inside, undefined);
  assert.equal((host as { glow?: string }).glow, "var(--window-red)");
  assert.ok(host?.at && host.at[1]! > 0.5, "stands in the window");
  assert.equal(morning.find((pose) => pose.id === "host")?.inside && true, true);
});

test("a warm evening seats more terrace guests than a rainy one", () => {
  const warm = terraceShare(22 * 60, { seats: 4, from: "16:00", to: "01:00" }, 0, 20, true);
  const wet = terraceShare(22 * 60, { seats: 4, from: "16:00", to: "01:00" }, 0.8, 14, true);
  assert.ok(warm > wet * 5, warm + " vs " + wet);
  const outside = (weather: { rain: number; temperature: number }) => terraceCrowd(places, 22 * 60, weather, true).people.length;
  assert.equal(outside({ rain: 0, temperature: 21 }), 4);
  assert.equal(outside({ rain: 0.9, temperature: 12 }), 0);
});

test("a grid front and a mapped front both yield one spot per person", () => {
  assert.equal(streetFaceSpots(building, 3, true).length, 3);
  const framed = streetFaceSpots({
    entrance: [10, 0, 10],
    frame: { x: 10, z: 10, yaw: 0, rings: [[[-2, -1], [2, -1], [2, 1], [-2, 1]]] },
  }, 2, false);
  assert.equal(framed.length, 2);
  assert.ok(framed.every((spot) => spot.at[1] > 0.5));
});

test("only staff take the map's own windows, each marked with its window", () => {
  const agents = [
    { id: "host", moving: false, place: "bar" },
    { id: "guest", moving: false, place: "bar" },
  ];
  const poses = agents.map((agent) => ({ id: agent.id, inside: { id: "bar" }, offstage: false }));
  const windows = [{ id: "win.1.0.0", at: [1, 0.4, 0] as [number, number, number], heading: 0 },
    { id: "win.1.1.0", at: [2, 0.4, 0] as [number, number, number], heading: 0 }];
  const claimed = new Set<string>();
  const night = applyFrontage(poses, agents, places, 22 * 60, { rain: 0, temperature: 20 }, true, windows, claimed);
  assert.equal((night.find((pose) => pose.id === "host") as { window?: string }).window, "win.1.0.0");
  assert.ok(night.find((pose) => pose.id === "guest")?.inside, "a visitor stays inside");
  assert.deepEqual([...claimed], ["win.1.0.0"]);
});
