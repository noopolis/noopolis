import { streetMesh } from "../src/city-blocks.js";
import { cityMesh } from "../src/city-mesh.js";

const walk = "#e7d7b8",
  edge = "#c5b798",
  asphalt = "#657674";
const carriage = 2.1,
  sidewalk = 1.12,
  setback = (carriage + sidewalk) / 2;

function threshold(p) {
  return [p.x + (p.kind === "house" ? 0.2 * p.shell.width : 0), p.z - (p.side * p.shell.depth) / 2];
}

function tactileCrossing(m, x, z, distance, alongX = false) {
  const pad = (offset, across, along, y, color) =>
    m.ground(
      x + (alongX ? offset : 0),
      z + (alongX ? 0 : offset),
      alongX ? along : across,
      alongX ? across : along,
      y,
      color,
    );
  pad(0, 2.05, distance, 0.372, "#a5836d");
  pad(0, 1.76, distance, 0.375, asphalt);
  const stripes = Math.max(4, Math.round(distance / 0.46));
  for (let i = 0; i < stripes; i++)
    pad(((i + 0.5) / stripes - 0.5) * distance, 1.51, (distance / stripes) * 0.55, 0.38, "#f2e7cc");
  for (const side of [-1, 1]) pad(side * (distance / 2 + 0.16), 1.55, 0.3, 0.383, "#d6ad72");
}

export function lakesideStreets(city) {
  const m = streetMesh(city);
  const crossings = new Map();
  for (const block of city.blocks) {
    const { x, z, homes, civic } = block,
      { width, depth } = city;
    const across = width / 2 - sidewalk / 2,
      end = depth / 2 - sidewalk / 2;
    m.tag(block.district.id);
    // Resurface the old mid-lane stripes where the new perimeter crossings replace them.
    m.ground(x - 2, z + depth / 2 + 1.7, 2.4, 1.7, 0.11, "#818a88");
    m.ground(x, z, width, carriage, 0.325, asphalt);
    for (const side of [-1, 1]) {
      // The two continuous curbs meet the perimeter walk at both ends.
      m.box(x, 0.28, z + side * setback, width, 0.09, sidewalk, walk);
      m.ground(x, z + side * (carriage / 2 + 0.035), width, 0.07, 0.374, edge);
      m.box(x + side * across, 0.23, z, sidewalk, 0.135, depth, walk);
      m.box(x, 0.23, z + side * end, width, 0.135, sidewalk, walk);
      for (let dx = -width / 2 + 1; dx < width / 2; dx += 1.6)
        m.ground(x + dx, z + side * setback, 0.025, sidewalk - 0.08, 0.374, edge);
    }
    for (const p of [...homes, ...civic]) {
      const [dx, dz] = threshold(p),
        foot = z + p.side * setback;
      m.ground(dx, (dz + foot) / 2, p.kind === "house" ? 0.88 : 1.42, Math.abs(dz - foot) + 0.18, 0.379, walk);
    }
    const row = civic.length ? civic : homes.slice(0, 1);
    for (const p of row) {
      const [dx] = threshold(p);
      tactileCrossing(m, dx, z, carriage);
      crossings.set(p.id, dx);
    }
    const next = city.blocks.find((b) => b.x === x && b.z > z && b.z - z === depth + city.gap);
    if (next) {
      const laneZ = z + (depth + city.gap) / 2;
      tactileCrossing(m, x - across, laneZ, city.gap + sidewalk);
      tactileCrossing(m, x + across, laneZ, city.gap + sidewalk);
    }
    if (!city.canal && city.channelX > x && city.channelX - x < width) {
      const foot = z + setback,
        start = x + width / 2 - 0.1;
      const stop = city.channelX;
      m.box((start + stop) / 2, 0.22, foot, stop - start, 0.15, sidewalk, walk);
      const bank = city.channelX - city.channelWidth / 2;
      tactileCrossing(m, (start + bank) / 2, foot, bank - start, true);
    }
  }
  m.tag(null);
  return { mesh: m, crossings };
}

export function walkingRoute(city, crossings, person) {
  const home = [...city.places.values()].find(
    (p) => p.kind === "house" && p.members.some((a) => a.id === person.id),
  );
  const work = [...city.places.values()].find(
    (p) => p.kind !== "house" && p.members.some((a) => a.id === person.id),
  );
  const block = city.blocks.find((b) => b.homes.includes(home) && b.civic.includes(work));
  const [hx, hz] = threshold(home),
    [wx, wz] = threshold(work),
    at = crossings.get(work.id);
  const from = block.z + home.side * setback,
    to = block.z + work.side * setback;
  const points = [
    [hx, hz],
    [hx, from],
    [at, from],
    [at, to],
    [wx, to],
    [wx, wz],
  ];
  const mesh = cityMesh();
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i - 1],
      [xx, zz] = points[i];
    mesh.ground((x + xx) / 2, (z + zz) / 2, Math.abs(xx - x) + 0.11, Math.abs(zz - z) + 0.11, 0.452, "#196454");
  }
  for (const [x, z] of [points[0], points.at(-1)]) {
    mesh.oval(x, 0.455, z, 0.19, 0.19, "#196454");
    mesh.oval(x, 0.46, z, 0.11, 0.11, "#e4efb2");
  }
  return { home, work, points, mesh };
}
