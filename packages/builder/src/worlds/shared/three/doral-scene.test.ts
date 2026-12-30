import { eyeCamera } from "../layout/index.ts";
import * as library from "./library/index.ts";
import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import { Group, Raycaster, Texture, Vector3, type TextureLoader, type WebGLRenderer } from "three";
import { DoralAerialGround } from "./doral-aerial-ground.ts";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { DoralEntranceLayer } from "./doral-entrance-layer.ts";
import { CourtView } from "./doral-textures.ts";
import { DoralSceneHost, groundsInView } from "./doral-entrance-host.ts";
import { foyerFloor, hallExits } from "./doral-exits.ts";
import { VenueGlbLayer } from "./venue-glb-layer.ts";
import { foyerSpot, hallSpot } from "./venue-zones.ts";
import type { SceneLighting } from "./scene-frame.ts";
import type { AxisView } from "./axis-camera.ts";

const view: AxisView = {
  w: 960, h: 600, scale: 1, ox: 0, oy: 0, right: [1, 0, 0], down: [0, 1, 0], front: [0, 0, 1],
  perspective: { eye: [-156.6333, 1, 102.0583], focal: 500, near: .05, far: 80 },
};

test("the deck, coping and water stay visible below the aerial fade", async () => {
  const loader = { loadAsync: async () => new Texture() } as unknown as TextureLoader;
  const ground = await DoralAerialGround.load(loader, "", 1, m => m);
  ground.sync(0, 1, view.perspective);
  const pool = ground.meshes.find(m => m.visible && m.geometry.hasAttribute("basin"))!;
  const surface = pool.geometry.getAttribute("basin"), pos = pool.geometry.getAttribute("position");
  const levels = new Map<number, number>();
  for (let i = 0; i < pos.count; i++) levels.set(surface.getX(i), Math.max(levels.get(surface.getX(i)) ?? 0, pos.getY(i)));
  expect(levels.size).toBe(3);
  expect(levels.get(0)).toEqual(levels.get(1));
  expect(levels.get(2)).toBeLessThan(levels.get(0)!);
  ground.dispose();
});

test("a view in the hall holds its previous picture until the chairs and the room are both present", () => {
  const layer = new VenueGlbLayer({} as WebGLRenderer);
  const hall = layer["zones"].get("plenary")!;
  hall.requested = true;
  expect(layer.hold(view)).toBe(true);
  hall.readyCount++;
  expect(layer.hold(view)).toBe(true);
  hall.readyCount++;
  expect(layer.hold(view)).toBe(false);
  expect(hallSpot({ ...view, perspective: { ...view.perspective!, eye: [-156.6333, 1, 95] } })).toBeUndefined();
  layer.dispose();
});

test("both doorways have leaves on each side and a light box above the opening", () => {
  const doors = hallExits(), pos = doors.geometry.getAttribute("position");
  const points = Array.from({ length: pos.count }, (_, i) => new Vector3().fromBufferAttribute(pos, i));
  for (const west of [true, false]) {
    const end = points.filter(p => west ? p.x < -10 : p.z > 6);
    expect(end.some(p => p.y > (west ? 2.3 : 2.55))).toBe(true);
    for (const side of [-1, 1]) expect(end.some(p => p.y < .05 && (west ? p.z : p.x) * side > .6)).toBe(true);
  }
  doors.geometry.dispose();
});

test("progress queries cannot consume the last entrance repaint while the clock is paused", () => {
  const host = new DoralSceneHost({} as WebGLRenderer);
  host["loading"] = true;
  expect(host.pending()).toBe(true);
  host["loading"] = false;
  host["readyDirty"] = true;
  expect(host.pending()).toBe(true);
  expect(host.pending()).toBe(true);
  host.begin();
  expect(host.pending()).toBe(false);
  host.dispose();
});

test("the sightline from the foyer to the rear wall has continuous indoor flooring", () => {
  const floor = foyerFloor(), down = new Vector3(0, -1, 0);
  for (let z = 171; z < 254; z++) {
    const ray = new Raycaster(new Vector3(60.88, 1.6, z), down);
    expect(ray.intersectObject(floor).length).toBeGreaterThan(0);
  }
  const forward = new Raycaster(new Vector3(60.88, 1.6, 189), new Vector3(0, 0, 1));
  expect(forward.intersectObject(floor)[0]?.distance).toBeLessThan(11);
  floor.geometry.dispose();
});

test("the entrance asks once under the configured site base even when the manifest is missing", async () => {
  const support = vi.spyOn(KTX2Loader.prototype, "detectSupport").mockReturnThis();
  const request = vi.fn(async () => ({ ok: false }));
  vi.stubGlobal("location", new URL("https://example.org/canvas/"));
  vi.stubGlobal("fetch", request);
  const layer = new DoralEntranceLayer({} as WebGLRenderer, 390);
  try {
    await layer["boot"]();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(`${import.meta.env.BASE_URL}doral-scene/manifest.json`);
  } finally { layer.dispose(); support.mockRestore(); vi.unstubAllGlobals(); }
});

test("a stationary entrance shares one level per part across stands and shadows", () => {
  const support = vi.spyOn(KTX2Loader.prototype, "detectSupport").mockReturnThis();
  try {
    const layer = new DoralEntranceLayer({} as WebGLRenderer, 800);
    try {
      layer["manifest"] = JSON.parse(readFileSync(new URL("../../../../public/doral-scene/manifest.json", import.meta.url), "utf8"));
      layer["activeLoads"] = 3; // Keep the queue on the page without starting requests.
      layer["eyeMetres"].set(25.5, 1.75, 1.8);
      for (let frame = 0; frame < 3; frame++) layer["updateLods"](Math.hypot(25.5, 1.8));
      const requests = layer["pendingQueue"].map(({ part }) => part);
      expect(requests.length).toBeGreaterThanOrEqual(16);
      expect(requests.length).toBe(new Set(requests).size);
      expect(layer.pending()).toBe(true);
    } finally { layer.dispose(); }
  } finally { support.mockRestore(); }
});

test("a phone returning to the overview releases the hall buffers and keeps the decoded room", () => {
  const layer = new VenueGlbLayer({} as WebGLRenderer);
  const hall = layer["zones"].get("plenary")!, wall = foyerFloor();
  hall.requested = true;
  hall.readyCount = hall.spec.assets.length;
  hall.root.add(wall);
  const freed = vi.spyOn(wall.geometry, "dispose");
  const phone = { ...view, w: 390 };
  layer.emit([], {} as SceneLighting, phone, false);
  expect(freed).not.toHaveBeenCalled();
  layer.emit([], {} as SceneLighting, { ...phone, perspective: { ...phone.perspective!, eye: [-160, 40, 0] } }, false);
  expect(freed).toHaveBeenCalledTimes(1);
  expect(layer.hold(phone)).toBe(false);
  expect(hall.root.children).toContain(wall);
  layer.dispose();
});

test("a phone drops the court behind the eye and restores it on the return", () => {
  const part = foyerFloor(), root = new Group(), court = new CourtView(), release = vi.fn();
  part.name = "Venue_hall-outside";
  root.add(part);
  const phone = { ...view, w: 390, perspective: { ...view.perspective!, eye: [61, 1, 268] as const } };
  court.set(phone, root, release);
  expect(part.visible).toBe(true);
  for (let frame = 0; frame < 3; frame++) court.set({ ...phone, front: [0, 0, -1] }, root, release);
  expect(part.visible).toBe(false);
  expect(release).toHaveBeenCalledTimes(1);
  court.set(phone, root, release);
  expect(part.visible).toBe(true);
  part.geometry.dispose();
});

test("the foyer is covered over the full approach to the hall", () => {
  const mesh = foyerFloor(), up = new Vector3(0, 1, 0);
  for (const z of [172, 181, 190, 195, 199, 215, 228, 249]) {
    const ceiling = new Raycaster(new Vector3(60.88, 1.6, z), up).intersectObject(mesh)[0];
    expect(ceiling?.distance).toBeGreaterThan(2);
    expect(ceiling?.distance).toBeLessThan(7);
  }
  mesh.geometry.dispose();
});

test("the entrance cannot start the welcome court behind the clubhouse", () => {
  const layer = new VenueGlbLayer({} as WebGLRenderer);
  const court = layer["zones"].get("welcome")!;
  court.requested = true;
  const load = vi.spyOn(layer as unknown as { ensureZoneLoaded(): void }, "ensureZoneLoaded");
  for (const w of [390, 1280]) {
    layer.emit([], {} as SceneLighting, { ...view, w, perspective: { ...view.perspective!, eye: [-140.875, 1.063, -12.75] } }, false);
  }
  expect(load).not.toHaveBeenCalled();
  layer.emit([], {} as SceneLighting, { ...view, perspective: { ...view.perspective!, eye: [-182, 1, 21] } }, false);
  expect(load).toHaveBeenCalledTimes(1);
  layer.dispose();
});

test("the porch hides the site maps until the eye turns or rises", () => {
  const approach = eyeCamera([-140.875, 1.063, -12.75], 1.49626, -.06506, 43.8, 1440, 900);
  expect(groundsInView(approach)).toBe(false);
  expect(groundsInView({ ...approach, front: [0, 0, 1] })).toBe(true);
  expect(groundsInView({ ...approach, perspective: { ...approach.perspective!, eye: [-140.875, 9.5, -12.75] } })).toBe(true);
});

test("the fitted city defers the air maps and the hall loads its seated figures independently of street walkers", () => {
  const flat = { ...view };
  delete flat.perspective;
  expect(groundsInView(flat)).toBe(false);
  for (const h of [740, 844]) {
    const phone = { ...flat, w: 390, h, scale: 2.16487 };
    expect(groundsInView(phone)).toBe(false);
    expect(groundsInView({ ...phone, scale: 4 })).toBe(true);
  }
  expect(groundsInView({ ...flat, scale: 6 })).toBe(true);
  const libraryLoad = vi.spyOn(library, "requestLibrary").mockImplementation(() => {});
  const layer = new VenueGlbLayer({} as WebGLRenderer);
  try {
    layer["ensureZoneLoaded"] = () => {};
    layer.hold(flat);
    expect(libraryLoad).not.toHaveBeenCalled();
    layer.hold(view);
    expect(libraryLoad).toHaveBeenCalledOnce();
  } finally { libraryLoad.mockRestore(); layer.dispose(); }
});

test("the three visitors stand on the carpet outside the chamber and clear of the aisle", async () => {
  const { doralParts } = await import("../../engines/street/three/doral-drawing.ts");
  const parts = await doralParts();
  const foyer = { ...view, perspective: { ...view.perspective!, eye: [-156.6333, 1, 96.292] } };
  const centre = foyerSpot(foyer)!;
  expect(hallSpot(foyer)).toBeUndefined();
  expect(foyerSpot(view)).toBeUndefined();
  const guests = parts.hall(foyer)!.figures;
  expect(guests).toHaveLength(3);
  for (const guest of guests) {
    expect(guest.act).toBe("stand");
    expect(guest.formal).toBeTruthy();
    expect(Math.abs(guest.x - centre[0]) / guest.unit).toBeGreaterThan(1.5);
    expect((guest.z - centre[2]) / guest.unit).toBeLessThan(-8);
  }
});

test("foyer light stays on and paired shoe shadows follow the three standing guests", () => {
  const visitors = { value: true }, floor = foyerFloor(visitors);
  const shader = { uniforms: {} as Record<string, object>, vertexShader: "", fragmentShader: "#include <color_fragment>" };
  const mat = floor.material;
  if (Array.isArray(mat)) throw Error("expected a single foyer material");
  mat.onBeforeCompile(shader as Parameters<typeof mat.onBeforeCompile>[0], {} as WebGLRenderer);
  expect(shader.uniforms["uGuests"]).toBe(visitors);
  expect(shader.fragmentShader.match(/contact\(carpet/g)).toHaveLength(3);
  expect(shader.fragmentShader).toContain("if (uGuests)");
  expect(shader.fragmentShader).toContain("vec3(.73,.69,.65)");
  mat.dispose();
  floor.geometry.dispose();
});
