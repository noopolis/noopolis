import assert from "node:assert/strict";
import { test } from "vitest";
import type { NormalizedLiveFrame } from "../../../core/index.ts";
import { citySolids, fixtureContact, type MeshFace, type PlacedFixture } from "../../../shared/layout/index.ts";
import { asMesh, type CityMesh } from "../../../shared/three/index.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { placeLabel, syncAbsentSeats, unroutedWarning } from "./street-live-helpers.ts";
import type { StreetScene } from "../layout/street-scene.ts";
import type { StreetCut } from "./street-playback-types.ts";

// A kitchen floor whose fridge door is drawn as two figures, shut and open, and a resident at rest at the fridge.
function kitchenAt(pose: Partial<StreetPose>): ReadonlySet<string> | undefined {
  const fridge: PlacedFixture = { name: "fridge", at: [1, .14, -2], heading: Math.PI / 2, scale: [1, 1, 1], id: "0.4:kit/fridge" };
  const cold = fixtureContact("fridge", "use", [1, .14, -2], fridge.heading, fridge.scale);
  assert.ok(cold);
  const door = (state: string): MeshFace => ({ points: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], paint: { rgb: [1, 1, 1], css: "#fff", emissive: false }, owner: null, figure: `${fridge.id}/${state}` });
  const drawn = citySolids();
  drawn.faces.push(door("on"), door("off"));
  const mesh = asMesh(drawn);
  const overlay = { id: "home", first: 0, end: 0, layers: [{ mesh, alpha: 1, floor: 0 }], inside: { index: 0, fixtures: [fridge] } } as unknown as StreetCut;
  const resident = { id: "julian", at: cold, inside: { id: "home", floor: 0 }, ...pose } as unknown as StreetPose;
  syncAbsentSeats(overlay, { agents: [] } as unknown as NormalizedLiveFrame, new Map([["julian", resident]]), new WeakMap<CityMesh, Set<string>>());
  return overlay.layers[0]?.hidden;
}

test("a resident at rest at the fridge opens its door, though everyone on foot walks in mode walk", () => {
  const hidden = kitchenAt({ mode: "walk" });
  assert.ok(hidden && [...hidden].every((id) => id.endsWith("/off")) && hidden.size === 1, "the open door shows and the shut one hides");
});

test("a resident walking past the fridge leaves it shut", () => {
  const hidden = kitchenAt({ mode: "walk", moving: true });
  assert.ok(hidden && [...hidden].every((id) => id.endsWith("/on")) && hidden.size === 1);
});

test("the missing route warning names places as people do, never by their internal ids", () => {
  const city = {
    places: new Map([["hackescher-markt", { name: "Hackescher Markt" }]]),
    buildings: new Map(),
    transit: { hubs: new Map([["hub-hauptbahnhof", { name: "Berlin Hauptbahnhof" }]]) },
  } as unknown as Pick<StreetScene, "places" | "buildings" | "transit">;
  const warning = unroutedWarning(city, { mode: "walk", from: "hackescher-markt", to: "hub-hauptbahnhof" });
  assert.equal(warning, "No mapped walk route from Hackescher Markt to Berlin Hauptbahnhof");
  assert.equal(placeLabel(city, "hub-alexanderplatz"), "Alexanderplatz");
  assert.equal(placeLabel(city, "museum-island"), "Museum island");
  assert.doesNotMatch(warning, /hub-|-/);
});
