// The sun's shadow map is fitted to a depth range (`reach`) sized from the city mesh and every drawn body
// (shared/view/scene-painter.ts: far = max(mesh extent, body at + 2 * radius * scale)). The theatre in its show state must
// not move that range: its own mesh and its awning and people stay inside what the rest of the city already sets, so the
// shadow camera of every other Pompeii view equals the base's.
import assert from "node:assert/strict";
import { test } from "vitest";
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { inFootprint } from "../../../shared/layout/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { venueLifePoses } from "../layout/pompeii-theatre-life.ts";
import { venueBuilding } from "../layout/pompeii-venue-schedule.ts";
import type { NightPose } from "../layout/red-window-figures.ts";
import { collectVenueMeshes } from "../three/pompeii-venue-meshes.ts";
import { drawnScene } from "../three/street-drawing.ts";

const map = cityMap("pompeii");
const theatre = venueBuilding(map, "large-theatre")!;
const l1 = (p: readonly number[]): number => Math.abs(p[0] ?? 0) + Math.abs(p[1] ?? 0) + Math.abs(p[2] ?? 0);

test("the theatre in its show state does not set the shadow camera's depth range", () => {
  const scene = drawnScene(cityMapScene(pompeiiSociety(), false, false));
  let far = 1, farAt: readonly number[] = [0, 0, 0];
  for (const face of scene.mesh.faces) for (const p of face.points) if (l1(p) > far) { far = l1(p); farAt = p; }
  assert.equal(inFootprint([farAt[0] ?? 0, farAt[2] ?? 0], theatre.rings), false, "the farthest point of the city is not the theatre's");
  const venues = collectVenueMeshes(map)!;
  for (const [venue, awning] of Object.entries(venues.awnings)) {
    const reach = l1(awning.at) + 2 * awning.radius;
    assert.ok(reach <= far, `the ${venue} awning reaches ${reach.toFixed(1)}, inside the city's ${far.toFixed(1)}`);
  }
  const show: NightPose[] = [];
  venueLifePoses(map, 11 * 60, (p) => show.push(p));
  assert.ok(show.length > 400);
  const people = Math.max(...show.map((p) => l1(p.at) + 2));
  assert.ok(people <= far, `the audience reaches ${people.toFixed(1)}, inside the city's ${far.toFixed(1)}`);
});
