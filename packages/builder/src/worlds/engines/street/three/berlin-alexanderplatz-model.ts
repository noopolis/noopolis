// Alexanderplatz station as an authored model with its baked light (Detailed look only).
import { alexanderplatzFrame, alexanderplatzPoint, alexanderplatzYaw } from "./berlin-alexanderplatz.ts";
import { coverMiddle, modelKeys, type StationModel } from "./berlin-station-model.ts";

// The hall between its two glass ends, and half its width at the glass walls, in metres from a middle line at v = -0.7.
const HALL = { west: -72.2, east: 92.1, half: 19.4, middle: -0.7 } as const;

const inside = (u: number, v: number): boolean => u > HALL.west && u < HALL.east && Math.abs(v - HALL.middle) < HALL.half;

export const ALEXANDERPLATZ_MODEL: StationModel = {
  owner: "berlin-alexanderplatz",
  file: "berlin-alexanderplatz-near",
  keys: modelKeys(2),
  frame: alexanderplatzFrame,
  point: alexanderplatzPoint,
  yaw: alexanderplatzYaw,
  reach: { west: -112, east: 98, north: -18, south: 18 },
  platform: (cover) => (cover.name === "Alexanderplatz" || cover.name === "Berlin Alexanderplatz") && inside(...alexanderplatzFrame(coverMiddle(cover))),
  // The map draws the hall in pieces: its outline, the floor under the tracks and two lift towers, all but one without a name.
  building: ({ name, centre }) => name === "Bahnhof Alexanderplatz" || (!name && inside(...alexanderplatzFrame(centre))),
  base: inside,
  roof: inside,
};
