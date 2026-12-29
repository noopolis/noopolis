// Rome's AD 320 geography against the published evidence (docs/cities/rome/terrain.md and streets.md): the Tiber's
// course, the dated ground levels, the gate and bridge positions and a street graph free of invented names.
import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { footprintOverlap, inFootprint } from "../../../shared/layout/index.ts";
import { cityMap } from "./city-map-data.ts";
import { SIDEWALK_WIDTH, wayHalfWidth, waySidewalkKerbs } from "./city-map-way-width.ts";
import { cityById } from "./city-registry.ts";

type Pt = readonly [number, number];

function inRing(p: Pt, ring: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if ((zi > p[1]) !== (zj > p[1]) && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

const rome = () => {
  const city = cityById("rome"), map = cityMap("rome");
  const at = (lat: number, lon: number): Pt => city.projection.project(lat, lon);
  const wet = (p: Pt): boolean => map.water.some(([outer, ...holes]) => inRing(p, outer!) && !holes.some((h) => inRing(p, h)));
  const elev = (lat: number, lon: number): number => map.groundOffset(...at(lat, lon)) * CITY_UNIT;
  return { map, at, wet, elev };
};

test("the Tiber bends west of the Campus Martius and round the Insula Tiberina", () => {
  const { at, wet } = rome();
  for (const [place, lat, lon] of [
    ["Area Sacra di Largo Argentina", 41.8953, 12.4768], ["Porticus Octaviae", 41.8926, 12.4786],
    ["Theatre of Marcellus", 41.8919, 12.4799], ["Forum Boarium", 41.8888, 12.481], ["Insula Tiberina", 41.8906, 12.4772],
    ["Piazza in Piscinula", 41.8889, 12.4774],
  ] as const) assert.ok(!wet(at(lat, lon)), `${place} is dry ground`);
  for (const [reach, lat, lon] of [
    ["above the island", 41.8916, 12.4760], ["left channel", 41.8910, 12.4786], ["right channel", 41.8900, 12.4773],
    ["at Pons Aemilius", 41.88934, 12.47937], ["below the Aventine", 41.8850, 12.4780],
  ] as const) assert.ok(wet(at(lat, lon)), `the river runs ${reach}`);
});

test("AD 320 ground levels follow the dated excavation levels above the river datum (6 m a.s.l.)", () => {
  const { elev } = rome();
  const near = (label: string, h: number, want: number, tol: number) =>
    assert.ok(Math.abs(h - want) <= tol, `${label} ${h.toFixed(1)} m, want ${want} +/- ${tol}`);
  near("Colosseum valley (20 m a.s.l., Asciutti 2015)", elev(41.8902, 12.4915), 14, 1.5);
  near("Forum near the Lacus Curtius (13 m a.s.l., Nisio and Madonna 2021)", elev(41.8923, 12.4855), 7, 1.5);
  assert.ok(elev(41.8861, 12.4859) <= 7, "Circus Maximus arena below 13 m a.s.l.");
  assert.ok(elev(41.89395, 12.48318) >= 37, "the Arx stands 43 m a.s.l. or more (Platner 1911)");
  assert.ok(elev(41.8890, 12.4875) >= 38, "the Palatine stands near 50 m a.s.l. (Platner 1911)");
  assert.ok(elev(41.8895, 12.4785) < 1, "the river is the datum");
});

test("gates, bridges and streets sit where the sources place them", () => {
  const { map, at, wet } = rome();
  const named = (name: string) => map.ways.filter((w) => w.name === name);
  const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]) * CITY_UNIT;
  const capena = at(41.884, 12.491);
  const appia = named("Via Appia")[0];
  assert.ok(appia && dist(appia.points[0]!, capena) < 15, "Via Appia leaves Porta Capena at its Pleiades point");
  for (const bridge of ["Pons Fabricius", "Pons Cestius", "Pons Aemilius", "Pons Sublicius"]) {
    const [deck] = named(bridge);
    assert.ok(deck, `${bridge} is mapped`);
    assert.ok(!wet(deck.points[0]!) && !wet(deck.points.at(-1)!), `${bridge} lands on dry ground`);
    const mid: Pt = [(deck.points[0]![0] + deck.points.at(-1)![0]) / 2, (deck.points[0]![1] + deck.points.at(-1)![1]) / 2];
    assert.ok(wet(mid), `${bridge} crosses water`);
  }
  // Via Tusculana is attested outside Porta Asinaria (Lanciani Tav. 37) and is mapped by the Caelian district only.
  const semita = named("Alta Semita").flatMap((w) => w.points), ridge = at(41.90322, 12.49295);
  assert.ok(semita.some((p, i) => i > 0 && ptSegDist(ridge, semita[i - 1]!, p) * CITY_UNIT < 40), "Alta Semita runs along the Quirinal ridge at its Pleiades point");
  assert.ok(semita.some((p) => dist(p, at(41.90715, 12.49858)) < 20), "Alta Semita leaves the old city at Porta Collina");
  for (const made of ["Via Circensis", "Clivus Pullius", "Vicus Argentarius", "Via Transtiberina",
    "Ripa Tiberis", "Via Triumphalis", "Via Triumphalis Flaminia", "Semita Palatina", "Ambulatio Colossei"]) {
    assert.equal(named(made).length, 0, `${made} is not an attested street on this line`);
  }
  for (const w of map.ways) {
    if (w.flags & 1) continue;
    for (const p of w.points) assert.ok(!wet(p), `${w.name ?? "street"} stays out of the river`);
  }
  const lata = named("Via Lata")[0]!;
  assert.ok(lata.points.every((p) => dist(p, at(41.8949, 12.4855)) > 120), "Via Lata keeps out of the Forum of Trajan");
});

test("monuments stand on their published points, clear of each other and of the streets", () => {
  const { map, at } = rome();
  const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]) * CITY_UNIT;
  // Pleiades points, the palace as the mean of its Domus Flavia, Domus Augustana and Stadium points, and the Baths of
  // Trajan midway between the excavated west and east exedrae (docs/cities/rome/streets.md).
  for (const [name, lat, lon, reachM] of [
    ["Septizodium", 41.88555, 12.4885, 10], ["Templum Divi Claudii", 41.88759, 12.49337, 30], ["Colossus Solis", 41.89087, 12.49099, 3],
    ["Domus Augustana", 41.88811, 12.48699, 15], ["Thermae Traiani", 41.8927, 12.496, 10], ["Amphitheatrum Flavium", 41.89026, 12.49239, 20],
  ] as const) {
    // The Caelian district replaces the Templum Divi Claudii slot with its own Claudium on the same point, centred 29 m north so the platform clears the base Clivus Scauri end.
    const b = map.buildings.find((x) => x.name === name || (name === "Templum Divi Claudii" && x.name === "Claudium"));
    assert.ok(b, `${name} is mapped`);
    assert.ok(dist(b.centre, at(lat, lon)) <= reachM, `${name} is ${dist(b.centre, at(lat, lon)).toFixed(0)} m off its point`);
  }
  const monuments = map.buildings.filter((b) => b.name && b.use !== "house" && !b.hidden);
  for (let i = 0; i < monuments.length; i++) {
    for (let j = i + 1; j < monuments.length; j++) {
      const a = monuments[i]!, b = monuments[j]!, shared = footprintOverlap(a.rings, b.rings) * CITY_UNIT * CITY_UNIT;
      assert.ok(shared < 1, `${a.name} and ${b.name} share ${shared.toFixed(0)} m2`);
    }
  }
  // Only roads under spanning aqueducts, triumphal arches and fortified city gates pass through a monument, as the real streets did.
  const spanning = new Set([
    "Arcus Neroniani", "Arcus Novus of Diocletian", "Arch of Claudius",
    "Porta Septimiana", "Porta Aurelia", "Porta Portuensis", "Aqua Traiana",
    "Porta Trigemina", "Porta Naevia", "Porta Ostiensis", "Porta Ardeatina", "Arco di San Lazzaro",
    "Porta Capena", "Porta Appia", "Porta Latina", "Porta Metronia", "Porta Asinaria", "Arcus Dolabellae et Silani", "Arch of Drusus", "Arcus Antoniniani",
    "Arch of Constantine", "Meta Sudans",
    "Arch of Gallienus", "Porta Praenestina", "Porta Tiburtina", "Aqua Iulia", "Arcus Caelemontani", "Porta Collina", "Porta Viminalis", "Porta Pinciana", "Porta Salaria", "Porta Nomentana", "Arcus Gordiani", "Aqua Virgo",
  ]);
  const gates = monuments.filter((m) => m.name?.startsWith("Porta ") && spanning.has(m.name));
  for (const w of map.ways) {
    for (let k = 1; k < w.points.length; k++) {
      const [a, b] = [w.points[k - 1]!, w.points[k]!], steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
      for (let t = 0; t <= steps; t++) {
        const p: [number, number] = [a[0] + ((b[0] - a[0]) * t) / steps, a[1] + ((b[1] - a[1]) * t) / steps];
        // A road reaches a gate through the wall: the wall footprint is open within 40 m of a gate it spans.
        const atGate = gates.some((g) => Math.hypot(p[0] - g.centre[0], p[1] - g.centre[1]) * CITY_UNIT <= 40);
        const hit = monuments.find((m) => !spanning.has(m.name ?? "") && !(atGate && m.name?.startsWith("Aurelian Wall")) && inFootprint(p, m.rings));
        assert.ok(!hit, `${w.name ?? "a street"} crosses ${hit?.name} at ${p.map((v) => v.toFixed(0)).join(",")}`);
      }
    }
  }
});

test("Rome's streets form one connected graph", () => {
  const { map } = rome();
  const key = (p: Pt) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}`;
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    return r;
  };
  for (const w of map.ways) for (const p of w.points) if (!parent.has(key(p))) parent.set(key(p), key(p));
  for (const w of map.ways) {
    for (let i = 1; i < w.points.length; i++) parent.set(find(key(w.points[i - 1]!)), find(key(w.points[i]!)));
  }
  const roots = new Set([...parent.keys()].map(find));
  assert.equal(roots.size, 1, `expected one street network, got ${roots.size}`);
});

function ptSegDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dz));
}

function segSegDist(a: Pt, b: Pt, c: Pt, d: Pt): number {
  const cross = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(ptSegDist(a, c, d), ptSegDist(b, c, d), ptSegDist(c, a, b), ptSegDist(d, a, b));
}

test("drawn road width and sidewalks stay clear of the Colossus of Sol pedestal", () => {
  const { map } = rome();
  const colossus = map.buildings.find((b) => b.name === "Colossus Solis");
  assert.ok(colossus && colossus.rings[0], "Colossus Solis is mapped");
  const ring = colossus.rings[0]!;
  for (const w of map.ways) {
    const fullHalf = wayHalfWidth(w) + (waySidewalkKerbs(w).some(Boolean) ? SIDEWALK_WIDTH : 0);
    let minD = Infinity;
    for (let k = 1; k < w.points.length; k++) {
      for (let i = 0; i < ring.length; i++) {
        minD = Math.min(minD, segSegDist(ring[i]!, ring[(i + 1) % ring.length]!, w.points[k - 1]!, w.points[k]!));
      }
    }
    const clearanceM = (minD - fullHalf) * CITY_UNIT;
    assert.ok(clearanceM >= 1.5, `${w.name ?? "street"} pavement encroaches on Colossus Solis (${clearanceM.toFixed(2)} m clear)`);
  }
});
