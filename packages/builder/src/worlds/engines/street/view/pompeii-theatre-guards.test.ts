// Integration guards for the Large Theatre pilot that run on the base commit too, so each can be seen failing there:
// the theatre's people by the clock, the awning in the drawn scene, the passages after an exterior click, the open sky,
// and the roofed Odeon. Rome, Athens and Amsterdam must draw no theatre people.
import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamSociety, pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { citySolids, inFootprint } from "../../../shared/layout/index.ts";
import { cutawayBuilder } from "../../../shared/three/index.ts";
import { landmarkBaseY } from "../layout/city-landmark-kit.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { drawLargeTheatre, drawOdeon } from "../layout/pompeii-landmark-venues.ts";
import type { NightPose } from "../layout/red-window-figures.ts";
import { shotSolids } from "../layout/street-shot-solids.ts";
import type { Point3 } from "../layout/street-path-types.ts";
import { drawnScene } from "../three/street-drawing.ts";
import { loadVenuePeople, nightStreetLife } from "./night-street-life.ts";

const map = cityMap("pompeii");
await loadVenuePeople();
const named = (name: string) => map.buildings.find((b) => !b.hidden && !b.outline && b.partOf === undefined && b.name === name)!;
const theatre = named("Large Theatre"), odeon = named("Odeon");
const hh = (h: number, m = 0): number => h * 60 + m;
const inTheatre = (minute: number): NightPose[] => {
  const out: NightPose[] = [];
  nightStreetLife(map, minute, (p) => out.push(p), []);
  return out.filter((p) => inFootprint([p.at[0] ?? 0, p.at[2] ?? 0], theatre.rings));
};

test("a seated audience during a performance, nobody outside it, actors only on stage during it", () => {
  const show = inTheatre(hh(11));
  assert.ok(show.filter((p) => p.posture === "seated").length >= 400, `seated audience at 11:00 (${show.length} people)`);
  assert.ok(show.filter((p) => p.posture === "standing").length >= 5, "actors stand on the stage at 11:00");
  for (const h of [3, 7, 15, 20]) assert.equal(inTheatre(hh(h)).length, 0, `empty at ${h}:00`);
  const doors = inTheatre(hh(9));
  assert.ok(doors.length > 0 && doors.every((p) => p.posture === "seated"), "spectators arrive before the actors do");
  assert.equal(inTheatre(hh(13)).filter((p) => p.posture === "standing").length, 0, "no actors in the dispersal");
});

test("the drawn Pompeii scene carries the awning in both states; other cities carry none", () => {
  const scene = drawnScene(cityMapScene(pompeiiSociety(), false, false)) as unknown as { venueMeshes?: { awnings: Record<string, { states: Record<string, { faces: unknown[] }> }> } };
  assert.ok(scene.venueMeshes, "venue meshes are drawn");
  assert.ok((scene.venueMeshes?.awnings["large-theatre"]?.states["deployed"]?.faces.length ?? 0) > 100);
  assert.ok((scene.venueMeshes?.awnings["large-theatre"]?.states["furled"]?.faces.length ?? 0) > 20);
  const ams = drawnScene(cityMapScene(amsterdamSociety(), false, false)) as unknown as { venueMeshes?: unknown };
  assert.equal(ams.venueMeshes, undefined);
  const rome: NightPose[] = [];
  for (const city of ["rome", "athens"]) nightStreetLife(cityMap(city), hh(11), (p) => rome.push(p), []);
  assert.equal(rome.length, 0, "Rome and Athens draw no theatre people");
});

test("the exterior click opens an interior with the crypta and the parodoi", () => {
  const scene = drawnScene(cityMapScene(pompeiiSociety(), false, false));
  const sec = cutawayBuilder(scene.mesh)(scene.buildings.get("large-theatre")!, 0, 1, 0)!;
  const labels = sec.inside.labels.map((l) => l.name).join(" | ");
  assert.match(labels, /Crypta/, labels);
  assert.match(labels, /Parodos/, labels);
});

test("open sky over the orchestra and cavea; the Odeon keeps its roof", () => {
  const m = citySolids();
  drawLargeTheatre(m, map, theatre);
  const y0 = landmarkBaseY(map, theatre);
  const sight = shotSolids(m.faces, [0, 0, 0], 1e9);
  const xs = theatre.rings[0]!.map((p) => p[0]), zs = theatre.rings[0]!.map((p) => p[1]);
  // A vertical ray over every point of a grid inside the footprint, above any stage wall, must meet nothing high up.
  let high = 0;
  for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) {
    const x = Math.min(...xs) + ((Math.max(...xs) - Math.min(...xs)) * (i + 0.5)) / 40, z = Math.min(...zs) + ((Math.max(...zs) - Math.min(...zs)) * (j + 0.5)) / 40;
    if (!inFootprint([x, z], theatre.rings)) continue;
    const from: Point3 = [x, y0 + 8.3, z], to: Point3 = [x, y0 + 20, z];
    if (sight.blocks(from, to)) high++;
  }
  assert.equal(high, 0, "nothing covers the theatre above 8 units");
  const o = citySolids();
  drawOdeon(o, map, odeon);
  const wallTop = landmarkBaseY(map, odeon) + 0.3 + 3.55;
  assert.ok(o.faces.filter((f) => f.points.some((p) => (p[1] ?? 0) > wallTop + 0.5)).length >= 4, "the Odeon roof stands above its walls");
});
