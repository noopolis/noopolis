import assert from "node:assert/strict";
import { test } from "vitest";

import type { Team } from "@noopolis/model";
import { applyFrontage, frontageOpen, streetFaceSpots, terraceShare } from "./frontage-spots.ts";

const building = { entrance: [0, 0.08, 0] as [number, number, number] };
const group = {
  frontage: {
    window: { color: "#9c1c2e", from: "11:00", to: "03:00", slots: 2 },
    terrace: { seats: 4, from: "16:00", to: "01:00" },
  },
} as Team;
const site = { id: "bar", members: [{ id: "host" }], building, group };
const places = new Map([["bar", site]]);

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
  assert.ok(host?.at && host.at[1]! > 0.5, "stands in the window");
  assert.equal(morning.find((pose) => pose.id === "host")?.inside && true, true);
});

test("a warm evening seats more terrace guests than a rainy one", () => {
  const warm = terraceShare(22 * 60, { seats: 4, from: "16:00", to: "01:00" }, 0, 20, true);
  const wet = terraceShare(22 * 60, { seats: 4, from: "16:00", to: "01:00" }, 0.8, 14, true);
  assert.ok(warm > wet * 5, warm + " vs " + wet);
  const guests = Array.from({ length: 8 }, (_, i) => ({ id: "guest-" + i, moving: false, place: "bar" }));
  const agents = [{ id: "host", moving: false, place: "bar" }, ...guests];
  const poses = agents.map((agent) => ({ id: agent.id, inside: { id: "bar" } }));
  const outside = (weather: { rain: number; temperature: number }) =>
    applyFrontage(poses, agents, places, 22 * 60, weather, true).filter((pose) => pose.posture === "seated" || (pose.posture === "standing" && pose.inside === undefined && pose.id !== "host")).length;
  assert.ok(outside({ rain: 0, temperature: 21 }) > outside({ rain: 0.9, temperature: 12 }));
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
