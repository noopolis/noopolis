import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "vitest";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { summitNeighborhood } from "../../../../simulation/catalog/summit-neighborhood-test-support.ts";
import { sceneBranch, validateSociety } from "@noopolis/model";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { loadStreetData } from "../layout/street-paths-context.ts";
import { cityLayout, floorInWorld, placeBounds, sceneCamera as cityCamera } from "../../../shared/layout/index.ts";
import { streetMesh } from "../layout/city-blocks.ts";
import { cutawayBuilder, anchorsOnly } from "../../../shared/three/index.ts";
import { placeAt } from "../../../shared/view/index.ts";
import type { CityPlace, CutawayPlace, Point3 } from "../../../shared/layout/index.ts";
import type { CityMesh } from "../../../shared/three/index.ts";

// A lookup that must hit: the test world always has the place, team or person it names.
function need<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new Error("Missing " + what);
  return value;
}
// A place once streetMesh has built its shell and entrance.
type Built = CityPlace & CutawayPlace & { anchor: Point3 };
const built = (city: { places: ReadonlyMap<string, CityPlace> }, id: string): Built => need(city.places.get(id), id) as Built;
const layerOf = (model: { layers: { alpha: number }[] }, index: number): { alpha: number } => need(model.layers[index], "layer " + index);

test("finding a resident on a closed floor allocates no polygons and matches the opened room", () => {
  const city = cityLayout(gridSociety(3));
  streetMesh(city);
  for (const id of ["home-3", "north-press"]) {
    const building = built(city, id);
    const landmarks = floorInWorld(building, 0, anchorsOnly), visible = floorInWorld(building, 0);
    assert.equal(landmarks.faces.length, 0);
    assert.ok(visible.faces.length > 50);
    assert.deepEqual(landmarks.seats, visible.seats);
    assert.deepEqual(landmarks.labels, visible.labels);
  }
});

test("zoom removes the roof, preserves the far wall and traces the near wall and room partitions", () => {
  const city = cityLayout(gridSociety(3)),
    street = streetMesh(city),
    home = built(city, "home-3");
  const cut = cutawayBuilder(street),
    yaw = 0,
    original = need(street.owners.get(home.id), home.id),
    neighbor = built(city, "home-2");
  const open = (place: Built, floor: number, amount: number, turn: number, plan = false) =>
    need(cut(place, floor, amount, turn, plan), "cutaway of " + place.id);
  assert.equal(cut(home, 0, 0, yaw), null);
  const part = open(home, 0, 0.4, yaw),
    full = open(home, 0, 1, yaw);
  assert.ok(layerOf(part, 2).alpha > 0 && layerOf(part, 2).alpha < 1);
  assert.equal(layerOf(part, 1).alpha, 1);
  assert.equal(layerOf(full, 2).alpha, 0);
  assert.equal(layerOf(full, 1).alpha, 0);
  assert.deepEqual(full.layers.map((layer) => !!layer.indoor), [true, false, false], "only the open floor takes indoor light");
  assert.equal(part.mesh, full.mesh);
  assert.ok((original.max[1] ?? NaN) > (need(full.mesh.owners.get(home.id), home.id).max[1] ?? NaN));
  assert.equal(
    full.end - full.first,
    original.faces.reduce((n, f) => n + 3 * (f.points.length - 2), 0),
  );
  const edge = (layer: { mesh: CityMesh }, side: number): number => {
    const z = home.z + (side * home.shell.depth) / 2;
    const verts = need(layer.mesh.owners.get(home.id), home.id)
      .faces.filter((f) => f.points.every((p) => Math.abs((p[2] ?? NaN) - z) < 0.00001))
      .flatMap((f) => f.points);
    return Math.max(...verts.map((v) => v[1] ?? NaN));
  };
  assert.ok(edge(full, 1) < edge(full, -1));
  assert.ok(edge(full, -1) >= home.shell.base + home.shell.height - 0.07);
  const front = full.contours.filter((w) => w.exterior);
  assert.equal(front.length, 1);
  assert.ok(need(front[0], "front wall").corners.every((v) => Math.abs(v[2] - home.z - home.shell.depth / 2) < 0.001));
  assert.ok(full.contours.some((w) => !w.exterior));
  const reverse = open(home, 0, 1, Math.PI);
  assert.ok(edge(reverse, -1) < edge(reverse, 1));
  assert.ok(reverse.contours.filter((w) => w.exterior).every((w) => w.corners.every((p) => p[2] < home.z)));
  assert.equal(open(home, 0, 1, 0, true).contours.filter((w) => w.exterior).length, 0);
  assert.deepEqual(reverse.inside.seats, full.inside.seats);
  const camera = cityCamera(
    placeBounds(home),
    2,
    { yaw: -0.65, tilt: 0.64, zoom: 1, orbitPan: { x: 0, y: 0 } },
    900,
    610,
  );
  const p = camera.project(neighbor.anchor);
  assert.equal(placeAt(street, camera, p.x, p.y), neighbor.id);
  assert.equal(placeAt(street, camera, p.x, p.y, full), neighbor.id);
  assert.deepEqual(full.inside.seats.map((n) => n.p.id).sort(), home.members.map((p) => p.id).sort());
});

test("the street uses the summit's saved rooms and seats on each floor", () => {
  const project = summitNeighborhood();
  const team = need(project.teams.find((g) => g.parentId === "summit-venue"), "a summit team");
  project.teams.push({ ...team, id: "observers", name: "Observer delegation" });
  const guest = need(project.people.find((p) => p.teamIds.includes(team.id)), "a guest");
  guest.teamIds = ["observers"];
  const city = cityLayout(sceneBranch(project, "lakeside"));
  const cut = cutawayBuilder(streetMesh(city));
  const venue = built(city, "summit-venue");
  const ground = need(cut(venue, 0, 1, 0), "ground floor");
  const upper = need(cut(venue, 1, 1, 0), "upper floor");

  assert.equal(venue.plan.floors.length, 2);
  assert.ok(ground.inside.labels.some((n) => n.name === "Plenary"));
  assert.deepEqual(upper.inside.labels.map((n) => n.name), ["Observer delegation"]);
  assert.ok(upper.inside.base > ground.inside.ceiling);
  assert.equal(upper.inside.seats[0]?.p, guest);
  assert.deepEqual([...upper.mesh.owners.keys()].sort(), [venue.id, guest.id, "@stairs/0"].sort());
  assert.ok(ground.mesh.owners.has("@stairs/1"));
  assert.ok(upper.contours.some(w => !w.exterior));
  const camera = cityCamera(placeBounds(venue), 4, { yaw: 0, tilt: 0, zoom: 1, orbitPan: { x: 0, y: 0 } }, 800, 600, true);
  for (const [level, next] of [[ground, 1], [upper, 0]] as const) {
    const at = camera.project(need(level.stairs, "stairs").at);
    assert.equal(placeAt(level.mesh, camera, at.x, at.y), "@stairs/" + next);
  }
  assert.equal(layerOf(upper, 2).alpha, 0);
});

test("a building with a hierarchy view opens onto its team and staff in the city", () => {
  const project = summitNeighborhood();
  need(project.teams.find((g) => g.id === "airport"), "the airport").sceneRenderer = "hierarchy";
  const city = cityLayout(sceneBranch(project, "lakeside"));
  const cut = cutawayBuilder(streetMesh(city));
  const airport = built(city, "airport");
  const floor = need(cut(airport, 0, 1, 0), "the airport roof opens");
  assert.equal(layerOf(floor, 2).alpha, 0);
  assert.deepEqual(floor.inside.labels.map((n) => n.name), ["Terminal operations"]);
  assert.deepEqual(floor.inside.seats.map((n) => n.p.id).sort(), airport.members.map((p) => p.id).sort());
});

test("a hall of studios opens over many short slices, and draws the cut built at once", () => {
  const scene = cityMapScene(validateSociety(registryDocument("society/amsterdam-ndsm")), false, false);
  const hall = need(scene.places.get("ndsm-studio"), "ndsm-studio").building;
  let clock = 0, slices = 1;
  const sliced = cutawayBuilder(scene.mesh, () => (clock += 4));
  assert.equal(sliced.prepared(hall, 0), undefined);
  while (!sliced.ready(hall, [0], 0)) slices++;
  assert.ok(slices > 10, "the NDSM-loods ground floor takes " + slices + " slices");
  const ready = need(sliced(hall, 0, 1, 0), "the sliced cut"), once = need(cutawayBuilder(scene.mesh)(hall, 0, 1, 0), "the cut at once");
  assert.equal(sliced.prepared(hall, 0), ready.inside);
  assert.equal(sliced.prepared(hall, 1), undefined);
  assert.equal(sliced.prepared({ ...hall }, 0), undefined);
  assert.ok(ready.mesh.deriveVertices(0), "its buffers are derived before it is drawn");
  // Software rendering draws a frame in seconds, so a floor may not need that many frames there.
  clock = 0;
  let softwareSlices = 1;
  const software = cutawayBuilder(scene.mesh, () => (clock += 4), true);
  while (!software.ready(hall, [0], 0)) softwareSlices++;
  assert.ok(softwareSlices * 10 < slices, "software rendering takes " + softwareSlices + " slices instead of " + slices);
  const digest = (mesh: CityMesh): string => createHash("sha1").update(new Float64Array(mesh.vertices)).digest("hex");
  assert.equal(digest(ready.mesh), digest(once.mesh));
  // The built floor then goes to the graphics card in steps: one a frame, but as many as fit the slice on software.
  const framesFor = (builder: typeof sliced, steps: number): number => {
    let left = steps, frames = 1;
    while (!builder.ready(hall, [0], 0, false, Infinity, () => --left <= 0)) frames++;
    return frames;
  };
  for (const builder of [sliced, software]) framesFor(builder, 1);
  assert.deepEqual([framesFor(sliced, 20), framesFor(software, 20)], [20, 1], "frames that 20 upload steps take");
});

test("a civic building set back in its lot opens its front facade down to the sill", () => {
  const city = cityLayout(gridSociety(15)),
    street = streetMesh(city),
    library = built(city, "south-library");
  const full = need(cutawayBuilder(street)(library, 0, 1, 0), "the library's ground floor");
  // At yaw 0 the camera looks from +z: no wall of the building in that half may stand above the sill. The room's
  // furniture belongs to the building too, so it is left out.
  const key = (points: readonly (readonly number[])[]): string => points.map((p) => p.map((v) => v.toFixed(3))).join(";");
  const furniture = new Set(floorInWorld(library, 0).faces.map((f) => key(f.points)));
  const sill = full.inside.base + 0.3;
  const tall = need(full.mesh.owners.get(library.id), library.id).faces
    .filter((f) => !furniture.has(key(f.points)) && f.points.every((p) => (p[2] ?? NaN) > library.z + 0.05) &&
      f.points.some((p) => (p[1] ?? NaN) > sill));
  assert.deepEqual(tall.map((f) => f.points.map((p) => p.map((v) => +v.toFixed(2)))), []);
});

test("Palacio Raggio lifts its open-storey window glass so windows stay transparent from front and reverse views", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const scene = cityMapScene(project, false, false);
  const flat = need(scene.places.get("home-mara-julian"), "home-mara-julian").building;
  const cut = cutawayBuilder(scene.mesh);
  const floor = floorInWorld(flat, 3);
  const owner = need(scene.mesh.owners.get(flat.id), flat.id);
  const floorGlass = owner.faces.filter((f) => f.figure?.startsWith("glass:") &&
    f.points.every((p) => (p[1] ?? 0) > floor.base && (p[1] ?? 0) < floor.ceiling));
  assert.ok(floorGlass.length >= 10, "Raggio storey 3 carries tagged window glass faces");
  // Check front, side and reverse camera angles (including the reverse lounge view at 3.588 rad).
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 3.588156, -0.604754]) {
    const open = need(cut(flat, 3, 1, yaw, false), "open Raggio floor 3 at yaw " + yaw);
    assert.equal(layerOf(open, 2).alpha, 0, "lifted glass layer is transparent");
    const openGlass = open.mesh.faces.filter((f) => f.figure?.startsWith("glass:") &&
      f.points.every((p) => (p[1] ?? 0) > floor.base && (p[1] ?? 0) < floor.ceiling));
    assert.equal(openGlass.length, 0, "no window glass remains in the open mesh at yaw " + yaw);
    // Verify no opaque stone wall face covers the centre of any lifted window opening.
    const stone = open.mesh.faces.filter((f) => f.owner === flat.id && f.points.length === 4);
    for (const pane of floorGlass) {
      const cx = pane.points.reduce((s, p) => s + (p[0] ?? 0), 0) / pane.points.length;
      const cy = pane.points.reduce((s, p) => s + (p[1] ?? 0), 0) / pane.points.length;
      const cz = pane.points.reduce((s, p) => s + (p[2] ?? 0), 0) / pane.points.length;
      const blocked = stone.some((face) => {
        const xs = face.points.map((p) => p[0] ?? 0), ys = face.points.map((p) => p[1] ?? 0), zs = face.points.map((p) => p[2] ?? 0);
        const spanX = Math.max(...xs) - Math.min(...xs), spanZ = Math.max(...zs) - Math.min(...zs);
        // Ignore thin mullions (< 0.05 wide); only reject wide opaque wall slabs covering the pane.
        if (Math.hypot(spanX, spanZ) < .2) return false;
        return cx > Math.min(...xs) + .02 && cx < Math.max(...xs) - .02 &&
          cy > Math.min(...ys) + .02 && cy < Math.max(...ys) - .02 &&
          cz > Math.min(...zs) + .02 && cz < Math.max(...zs) - .02;
      });
      assert.equal(blocked, false, `opaque wall blocks window (${cx.toFixed(2)}, ${cy.toFixed(2)}, ${cz.toFixed(2)}) at yaw ${yaw}`);
    }
  }
});

test("zooming across both detail thresholds keeps the open home's fixture placements", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const scene = cityMapScene(project, false, false);
  const home = need(scene.places.get("home-mara-julian"), "home").building;
  const cut = cutawayBuilder(scene.mesh, () => 0);
  const open = (scale: number, index = 3) => {
    assert.ok(cut.ready(home, [index], 0, false, scale));
    return need(cut(home, index, 1, 0), "open floor");
  };
  const front = open(42), above = open(26), side = open(37);
  assert.deepEqual([front.detail, above.detail, side.detail], ["near", "far", "near"]);
  assert.notEqual(front.mesh, above.mesh);
  assert.ok(front.inside.fixtures?.length);
  assert.ok(front.inside.fixtures === above.inside.fixtures && above.inside.fixtures === side.inside.fixtures);
  const below = open(37, 2);
  assert.ok(below.inside.base < front.inside.base);
  assert.ok(below.inside.fixtures !== front.inside.fixtures);
  assert.ok(open(37).inside.fixtures === front.inside.fixtures);
  cut.forget(home.id);
  assert.ok(open(42).inside.fixtures !== front.inside.fixtures);
});
