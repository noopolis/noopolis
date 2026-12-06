import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import { planFootprint } from "../../../shared/layout/footprint-plan.ts";
import { BERLIN_MUSEUM_ISLAND_LANDMARKS } from "./berlin-landmark-museum-island.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { RESIDENT_SCALE } from "./city-map-levels.ts";
import { mapVisits, mapBuildingId } from "./city-map-visit.ts";

const map = cityMap("berlin");
const named = (name: string): MapBuilding =>
  map.buildings.find((b) => b.name === name && !b.hidden && b.partOf === undefined)!;

describe("Berlin Museum Island and Neue Synagoge landmarks", () => {
  const expected: readonly [key: string, osmName: string, storeys: number, labels: readonly string[]][] = [
    ["berlin/altes-museum", "Altes Museum", 2, ["Vorhalle", "Rotunde", "Kassettendecke"]],
    ["berlin/berliner-dom", "Berliner Dom", 2, ["Hohenzollerngruft", "Predigtkirche", "Hochaltar", "Sauer-Orgel"]],
    ["berlin/neues-museum", "Neues Museum", 3, ["Ägyptischer Hof", "Treppenhalle", "Nordkuppelsaal (Nofretete)"]],
    ["berlin/alte-nationalgalerie", "Alte Nationalgalerie", 3, ["Skulpturenhalle", "Apsissaal"]],
    ["berlin/pergamonmuseum", "Pergamonmuseum", 2, ["Pergamonaltar", "Ischtar-Tor", "Markttor von Milet"]],
    ["berlin/bode-museum", "Bode-Museum", 2, ["Große Kuppelhalle", "Basilika", "Kuppelgalerie"]],
    ["berlin/james-simon-galerie", "James-Simon-Galerie", 2, ["Auditorium", "Kolonnaden-Foyer"]],
    ["berlin/neue-synagoge", "Neue Synagoge", 2, ["Eingangshalle", "Centrum Judaicum", "Kuppelgalerie"]],
  ];

  it("draws detailed exteriors and opens each landmark for interior visit with expected rooms and labels", () => {
    const visits = mapVisits(map, new Set());
    for (const [key, osmName, storeys, labels] of expected) {
      const b = named(osmName);
      assert.ok(b, "missing OSM building " + osmName);
      const landmark = BERLIN_MUSEUM_ISLAND_LANDMARKS[key];
      assert.ok(landmark, "missing landmark " + key);

      const m = citySolids();
      landmark.draw(m, map, b);
      expect(m.faces.length, key + " face count").toBeGreaterThan(200);

      const own = landmark.plan(map, b, []);
      expect(own.storeys, key + " storeys").toBe(storeys);

      const { frame } = planFootprint({
        rings: b.rings, door: b.rings[0]![0]!, base: 0.34, eave: own.eave, kind: "office",
        scale: RESIDENT_SCALE, floors: own.floors, spare: own.spare, storeys: own.storeys, rows: 2,
        axis: own.axis, hall: own.hall, fixtures: own.fixtures,
      });
      const foundLabels = new Set(frame.fixtures?.flatMap((f) => f.labels.map((l) => l.name)) ?? []);
      for (const label of labels) assert.ok(foundLabels.has(label), key + " missing interior label " + label);

      const opened = visits.open(mapBuildingId(b.index));
      assert.ok(opened, key + " opens for visit");
      expect(opened.building.plan.floors.length).toBe(storeys);
    }
  });

  it("places Cantian's granite bowl in the Lustgarten in front of Altes Museum", () => {
    const b = named("Altes Museum");
    const lustgarten = map.cover.find((c) => c.name === "Lustgarten");
    assert.ok(lustgarten, "Lustgarten cover present");
    const m = citySolids();
    BERLIN_MUSEUM_ISLAND_LANDMARKS["berlin/altes-museum"]!.draw(m, map, b);
    const bowlFacesInLustgarten = m.faces.filter(
      (f) => f.points.some((p) => inFootprint([p[0] ?? 0, p[2] ?? 0], lustgarten.rings)),
    );
    expect(bowlFacesInLustgarten.length).toBeGreaterThan(40);
  });
});
