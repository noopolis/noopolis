// Friedrichstraße station as an authored model with its baked light (Detailed look only).
import { FRAMES, shedFrame, shedLines } from "./berlin-station-shed.ts";
import { stationFrame, stationPoint, stationYaw } from "./berlin-friedrichstrasse.ts";
import { coverMiddle, modelKeys, type StationModel } from "./berlin-station-model.ts";

export const FRIEDRICHSTRASSE_MODEL: StationModel = {
  owner: "berlin-friedrichstrasse",
  file: "berlin-friedrichstrasse-near",
  keys: modelKeys(1),
  frame: stationFrame,
  point: stationPoint,
  yaw: stationYaw,
  reach: { west: -92, east: 84, north: -4, south: 54 },
  platform(cover) {
    if (cover.name !== "Friedrichstraße" && cover.name !== "Berlin Friedrichstraße") return false;
    const [u, v] = stationFrame(coverMiddle(cover));
    return Math.abs(u) < 80 && v > 0 && v < 50;
  },
  building: ({ name }) => name === "S Friedrichstraße",
  base(u, v) {
    const [north, , south] = shedLines(u), ends = [0, FRAMES - 1].map((i) => {
      const [a, , b] = shedFrame(i);
      return a[0] + (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]);
    });
    return v > north - 0.5 && v < south + 0.8 && u > ends[0]! && u < ends[1]!;
  },
  roof(u, v) {
    if (u < shedFrame(0)[2][0] || u > shedFrame(FRAMES - 1)[2][0]) return false;
    const [north, , south] = shedLines(u);
    return v > north && v < south;
  },
};
