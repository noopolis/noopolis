// Round 2 guards for the Pompeii work and leisure lane. Each one fails on the first-round code.
// 1. The Stabian, Forum and Central Baths are built from the excavated P-LOD room outlines.
// 2. The Central Baths have no frigidarium (Mau 1899 ch. XXIX) and keep their shops, store room and entrance rooms.
// 3. Every recorded-trade parcel has its own source; generic workshops say "(Reconstructed)"; fullonicae are titled
//    Fullonica; the food-trade exclusion is a rule by type, not a list of ids.
// 4. The wall towers are lava rubble with stucco (Mau ch. XXXII), not Nocera tuff.
import assert from "node:assert/strict";
import { test } from "vitest";
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { cutawayBuilder } from "../../../shared/three/index.ts";
import { cityMap } from "./city-map-data.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";
import { CENTRAL_HALLS } from "./pompeii-central-baths.ts";
import { FORUM_HALLS } from "./pompeii-forum-baths.ts";
import { pompeiiHouse, type PompeiiHouse } from "./pompeii-house-plan.ts";
import { CENTRAL_SPACES, FORUM_SPACES, STABIAN_SPACES } from "./pompeii-bath-plod-spaces.ts";
import { STABIAN_HALLS } from "./pompeii-stabian-baths.ts";
import { pompeiiWorkLabels } from "./pompeii-work-house-fittings.ts";
import { ALL_FULLONICA_IDS, ALL_HOUSE_BATH_IDS, ALL_TRADE_WORKSHOP_IDS, pompeiiWorkSpec, pompeiiWorkSpecById } from "./pompeii-work-registry.ts";
import { drawnScene } from "../three/street-drawing.ts";

const labelsOf = (b: Parameters<ReturnType<typeof cutawayBuilder>>[0], cut: ReturnType<typeof cutawayBuilder>): string[] =>
  cut(b, 0, 1, 0)!.inside.labels.map((l) => l.name);

test("Stabian, Forum and Central Baths rooms come from the excavated P-LOD outlines", () => {
  for (const [name, halls, spaces, min] of [
    ["Stabian", STABIAN_HALLS, STABIAN_SPACES, 30], ["Forum", FORUM_HALLS, FORUM_SPACES, 15], ["Central", CENTRAL_HALLS, CENTRAL_SPACES, 20],
  ] as const) {
    assert.ok(halls.length >= min, `${name} Baths has ${halls.length} outline-built rooms, expected at least ${min}`);
    for (const h of halls) assert.ok(spaces[h.id] && spaces[h.id]!.length >= 6, `${name} room ${h.id} has an excavated outline`);
  }
});

test("Stabian and Forum Baths show the bowling course and the garden court Mau describes", () => {
  const scene = drawnScene(cityMapScene(pompeiiSociety(), false, false));
  const cut = cutawayBuilder(scene.mesh);
  const stabian = labelsOf(scene.buildings.get("stabian-baths")!, cut);
  const forum = labelsOf(scene.buildings.get("forum-baths")!, cut);
  assert.ok(stabian.includes("Bowling Course"), `Stabian Baths has its bowling course (got ${stabian.join(", ")})`);
  assert.ok(forum.includes("Colonnaded Garden Court"), "Forum Baths court is a garden");
  assert.equal(forum.includes("Palaestra"), false, "Mau ch. XXVIII: the Forum Baths court is not a palaestra");
});

test("Central Baths have no frigidarium and keep shops, store room and entrance rooms", () => {
  const map = cityMap("pompeii");
  const scene = drawnScene(cityMapScene(pompeiiSociety(), false, false));
  const mb = map.buildings.find((x) => !x.hidden && !x.outline && /central baths|terme centrali/i.test(x.name ?? ""))!;
  const vis = scene.visits!.open(mapBuildingId(mb.index))!;
  const labels = labelsOf(vis.building, cutawayBuilder({ owners: { get: (id) => vis.shell.owners.get(id) } }));
  assert.equal(labels.some((l) => /frigidarium/i.test(l)), false, `no frigidarium in the Central Baths (got ${labels.join(", ")})`);
  for (const need of ["Store Room (Mau i, l)", "Shops and Booths (Mau k, m, n, o)", "Entrance Rooms (Mau b, c)"]) {
    assert.ok(labels.includes(need), `Central Baths keeps "${need}"`);
  }
});

test("Every recorded-trade parcel has its own source and generic workshops say Reconstructed", () => {
  const ids = [...ALL_FULLONICA_IDS, ...ALL_TRADE_WORKSHOP_IDS, ...ALL_HOUSE_BATH_IDS];
  assert.equal(ids.length, 9 + 25 + 8);
  const sources = new Set<string>();
  for (const id of ids) {
    const spec = pompeiiWorkSpecById(id)!;
    assert.ok(spec.source.includes(id), `${id} source names its own parcel`);
    assert.equal(/ch\. XLVI\b|ch\. XLIII|ch\. XXX\b/.test(spec.source), false, `${id} cites no wrong Mau chapter`);
    sources.add(spec.source);
  }
  assert.equal(sources.size, ids.length, "no two parcels share one source string");
  const generic = pompeiiWorkSpec({ id: "zz-generic", rooms: [], domus: false } as unknown as PompeiiHouse, { use: "works", name: "" } as never)!;
  assert.equal(generic.reconstructed, true);
  assert.match(generic.title, /Reconstructed/);
  const labels = pompeiiWorkLabels({ id: "zz-generic", rooms: [{ id: "a", use: "taberna", ring: [[0, 0], [4, 0], [4, 4], [0, 4]] }] } as unknown as PompeiiHouse, { use: "works", name: "" } as never);
  assert.match(labels![0]!.name, /\(Reconstructed\)/);
});

test("Fullonicae are titled Fullonica in the app", () => {
  const map = cityMap("pompeii");
  const scene = drawnScene(cityMapScene(pompeiiSociety(), false, false));
  let seen = 0;
  for (const b of map.buildings) {
    if (b.hidden || b.outline) continue;
    const plan = pompeiiHouse(b);
    if (!plan || !ALL_FULLONICA_IDS.has(plan.id)) continue;
    const vis = scene.visits!.open(mapBuildingId(b.index))!;
    assert.match(vis.building.name, /fullonica|fullery/i, `${plan.id} is titled "${vis.building.name}"`);
    seen++;
  }
  assert.equal(seen, 9);
});

test("Food-trade exclusion is a rule by type, not a list of parcel ids", () => {
  const room = (use: string) => ({ id: "a", use, ring: [[0, 0], [4, 0], [4, 4], [0, 4]] });
  const works = { use: "works", name: "" } as never;
  assert.equal(pompeiiWorkSpec({ id: "zz-bakery", rooms: [room("bakery")] } as unknown as PompeiiHouse, works), undefined, "a plan with a bakery room is left to the food lane");
  assert.equal(pompeiiWorkSpec({ id: "zz-special", rooms: [room("taberna")], special: "lupanar" } as unknown as PompeiiHouse, works), undefined, "a special venue is left to the food lane");
  assert.equal(pompeiiWorkSpec({ id: "zz-named", rooms: [room("taberna")] } as unknown as PompeiiHouse, { use: "works", name: "Caupona of Nobody" } as never), undefined, "a named caupona is left to the food lane");
  assert.ok(pompeiiWorkSpec({ id: "zz-shop", rooms: [room("taberna")] } as unknown as PompeiiHouse, works), "a plain workshop parcel still gets the generic workshop");
});

test("City-wall towers are lava rubble with stucco, not Nocera tuff (Mau ch. XXXII)", () => {
  const map = cityMap("pompeii");
  const visits = mapVisits(map, new Set());
  const t = map.buildings.find((b) => !b.hidden && !b.outline && b.use === "ruin" && /^torre\b|tower/i.test(b.name ?? ""))!;
  const vis = visits.open(mapBuildingId(t.index))!;
  const cut = cutawayBuilder({ owners: { get: (id) => vis.shell.owners.get(id) } });
  const css = new Set(cut(vis.building, 0, 1, 0)!.mesh.faces.map((f) => (f as { paint?: { css?: string } }).paint?.css));
  assert.ok(css.has("rgb(95,90,85)") && css.has("rgb(196,184,164)"), `tower walls are lava rubble and stucco (got ${[...css].join(", ")})`);
});
