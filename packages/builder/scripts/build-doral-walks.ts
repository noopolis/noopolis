// Finish the surveyed paths on the measured map after baking. Coordinates are tenths of a map unit.
import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("../../registry/cities/doral-detailed/map.json", import.meta.url);
const map = JSON.parse(readFileSync(file, "utf8")) as { names: string[]; ways: Record<"points" | "kind" | "flags" | "layer" | "name" | "width" | "lanes", number[]> };
const { points, kind, flags, layer, name, width, lanes } = map.ways;

// Keep the dealership on the map without a vehicle marque.
const dealership = map.names.findIndex(name => name.startsWith("Go Palmetto "));
if (dealership >= 0) map.names[dealership] = "Palmetto car dealership";

// Round the west corner of Lodge 1 instead of cutting the corner of its wall.
const bend = [20, -45, 27, -22, -62, -44];
let found = false;
for (let i = 0; i < points.length; i += 1 + 2 * points[i]!) {
  // End the pool drive walk on the apron outside the north-east door.
  if (points[i + 1] === -1838 && points[i + 2] === 226 && points[i] === 5 && points[i + 9] === 3 && points[i + 10] === 82) {
    points.splice(i + 9, 2, 9, 67);
  }
  if (points[i + 1] !== -1715 || points[i + 2] !== 944) continue;
  const j = i + 9;
  if (points[j] === 47 && points[j + 1] === -52) {
    points.splice(j, 4, ...bend);
    points[i] = points[i]! + 1;
  }
  found = bend.every((v, k) => points[j + k] === v);
}
if (!found) throw Error("The west walk has changed");

// Join the ends of the passage and the pool drive across the paved court.
const crossing = [2, -1645, 396, 64, -11];
if (!crossing.every((v, k) => points[points.length - crossing.length + k] === v)) {
  points.push(...crossing);
  kind.push(4);
  flags.push(16);
  layer.push(0);
  name.push(-1);
  width.push(32);
  lanes.push(0);
}
writeFileSync(file, JSON.stringify(map));
