import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { MODEL_PER_METRE, cafeService, floorInWorld, materialRgb, streetLocator, streetNavigation, type Placed } from "../../../shared/layout/index.ts";
import { CORE_WALK_M, SPHERE_CORE_M } from "./berlin-landmark-fernsehturm-sphere.ts";
import { SPHERE_CAFE_LOOK as LOOK } from "./skin-berlin-landmarks.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { preloadInteriorKit } from "../../../shared/three/index.ts";

// Brewed Awakening in the Sphere: Crema-12 makes at the counter, Max Blackwood carries every cup to the tables.
const project: Society = validateSociety(registryDocument("society/scene-brewed-awakening"));
project.population = undefined;
const scene = cityMapScene(project, false, false), cafe = scene.buildings.get("brewed-awakening")!;
const locate = streetLocator(scene, project, streetNavigation(scene, project).resolve);
const anchor = (id: string): Placed => {
  const found = locate("brewed-awakening", id);
  assert.ok(!found.offstage && found.inside?.floor === 2, id + " is in the Sphere café");
  return found;
};
const maker = anchor("crema-12"), runner = anchor("max-blackwood"), m = (runner.interiorScale ?? 1) * MODEL_PER_METRE;
// Every guest place in the room: guests one after another, each given its own place by the locator, until the room is
// full and the next waits elsewhere.
const guests = new Map<string, Placed>();
for (let i = 0; i < 40; i++) {
  const guest = locate("brewed-awakening", "guest-" + i);
  if (guest.offstage || guest.inside?.floor !== 2) break;
  const key = guest.at.map((v) => v.toFixed(3)).join("/");
  if (![...guests.values()].some((other) => other.at.map((v) => v.toFixed(3)).join("/") === key)) guests.set("guest-" + i, guest);
}
const service = cafeService(maker, runner, [...guests.values()][0]!.at, (id) => guests.get(id), 1.34)!;

// What stands in the way of a walker: every face of the café floor that rises between knee and chest height, seen from
// above as a convex outline in the floor's plane.
const floorY = service.maker[1];
const obstaclesAtFloor = () => floorInWorld(cafe, 2).faces
  // The runner's standing placeholder is hidden when she walks.
  .filter(face => face.figure !== "max-blackwood").map((face) => face.points).filter((points) => {
  const ys = points.map((p) => p[1] ?? 0), low = Math.min(...ys) - floorY, high = Math.max(...ys) - floorY;
  return high > .25 * m && low < 1.2 * m;
}).map((points) => {
  const outline = points.map((p): [number, number] => [p[0] ?? 0, p[2] ?? 0]);
  const xs = outline.map(([x]) => x), zs = outline.map(([, z]) => z);
  return { outline, left: Math.min(...xs), right: Math.max(...xs), near: Math.min(...zs), far: Math.max(...zs) };
});
const segment = (p: [number, number], a: [number, number], b: [number, number]): number => {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};
const clearance = (p: [number, number], obstacles: ReturnType<typeof obstaclesAtFloor>): number => {
  const margin = AISLE_M / 2 * m;
  const close = obstacles.filter(({ left, right, near, far }) =>
    left < p[0] + margin && right > p[0] - margin && near < p[1] + margin && far > p[1] - margin);
  return Math.min(...close.map(({ outline }) => distance(p, outline)));
};
function distance(p: [number, number], outline: [number, number][]): number {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, zi] = outline[i]!, [xj, zj] = outline[j]!;
    if ((zi > p[1]) !== (zj > p[1]) && p[0] < (xj - xi) * (p[1] - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside ? 0 : Math.min(...outline.map((a, i) => segment(p, a, outline[(i + 1) % outline.length]!)));
}

// A clear aisle a runner with a tray walks without brushing a chair: 80 cm wide, so 40 cm each side of the walk.
const AISLE_M = .8, ENDS_M = .9;

test("the Sphere café seats its guests at tables and Max reaches every one from the counter", () => {
  assert.ok(guests.size >= 6, "the café seats at least six guests");
  for (const id of guests.keys()) assert.ok(service.route("post", { guest: id }).length > 0, "a way to " + id);
});

function checkAisles(obstacles: ReturnType<typeof obstaclesAtFloor>): void {
  const walks = [["post", "pass"], ["post", "till"], ...[...guests.keys()].map((id) => ["post", { guest: id }] as const)] as const;
  for (const [from, to] of walks) {
    const walk = service.route(from, to), name = JSON.stringify(to);
    // Leave out the last steps at either end, where the runner stands at the counter or beside a chair on purpose.
    for (let d = ENDS_M * m; d <= walk.length - ENDS_M * m; d += .1 * m) {
      const { at } = walk.at(d), clear = clearance([at[0], at[2]], obstacles) / m;
      assert.ok(clear >= AISLE_M / 2, `${name}: ${clear.toFixed(2)} m clear at ${(d / m).toFixed(1)} m of ${(walk.length / m).toFixed(1)} m`);
    }
  }
}

test("Max has 80 cm aisles to the pass, till and every table before and after the models load", async () => {
  const before = obstaclesAtFloor();
  checkAisles(before);
  await preloadInteriorKit();
  const after = obstaclesAtFloor();
  assert.ok(after.length > before.length);
  checkAisles(after);
});

test("Max stops beside every guest at an open side of the table, clear of each chair, table and the glass", () => {
  const regulars = new Map(["gus-ledger", "dev-hayes"].map((id) => [id, anchor(id)] as const));
  const all = cafeService(maker, runner, [...guests.values()][0]!.at, (id) => regulars.get(id) ?? guests.get(id), 1.34)!;
  const obstacles = obstaclesAtFloor();
  for (const id of [...regulars.keys(), ...guests.keys()]) {
    const walk = all.route("post", { guest: id }), { at } = walk.at(walk.length), clear = clearance([at[0], at[2]], obstacles) / m;
    assert.ok(clear >= AISLE_M / 2, `${id}: Max stands ${clear.toFixed(2)} m from the nearest chair, table or wall`);
  }
});

test("the regulars are shown to tables, not left standing at the counter while a seat is free", () => {
  for (const id of ["gus-ledger", "dev-hayes"]) assert.equal(anchor(id).posture, "seated", id + " sits at a table");
});

test("the middle floor round the core is dressed with a rug, standing tables, plants and a pastry case", () => {
  const faces = floorInWorld(cafe, 2).faces, xs = faces.flatMap((f) => f.points.map((p) => p[0] ?? 0)), zs = faces.flatMap((f) => f.points.map((p) => p[2] ?? 0));
  const mid = (a: number[]): number => (a.reduce((p, q) => Math.min(p, q)) + a.reduce((p, q) => Math.max(p, q))) / 2;
  const cx = mid(xs), cz = mid(zs);
  // Faces in a colour, whatever light their side takes: each channel scaled alike.
  const tinted = (rgb: readonly number[], hex: string): boolean => {
    const base = materialRgb(hex), k = (rgb[0] ?? 0) / base[0];
    return k > .5 && k < 1.01 && base.every((v, i) => Math.abs((rgb[i] ?? 0) - v * k) < .005);
  };
  const painted = (hex: string): { r: number; top: number }[] => faces.filter((f) => tinted(f.paint.rgb, hex))
    .map((f) => ({ r: Math.min(...f.points.map((p) => Math.hypot((p[0] ?? 0) - cx, (p[2] ?? 0) - cz))) / m, top: (Math.max(...f.points.map((p) => p[1] ?? 0)) - floorY) / m })).filter(({ top }) => top > -.05);
  const band = (pieces: { r: number }[]): boolean => pieces.filter(({ r }) => r > SPHERE_CORE_M + CORE_WALK_M + .4 && r < 6.7 / MODEL_PER_METRE).length >= 4;
  assert.ok(band(painted(LOOK.rug)), "a rug lies on the middle floor");
  assert.ok(band(painted(LOOK.standTop)) && painted(LOOK.standTop).some(({ top }) => top > 1), "standing tables stand there, their tops at bar height");
  assert.ok(band(painted(LOOK.pot)), "plants in pots");
  assert.ok(band(painted(LOOK.caseBody)) && band(painted(LOOK.caseGlass)), "and a pastry case with its glass shelf of cakes");
});
