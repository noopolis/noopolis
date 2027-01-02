import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { setRenderLook } from "../../core/index.ts";
import { BufferGeometry, Mesh, RawShaderMaterial, type Object3D, type WebGLRenderer } from "three";
import { bedMotion, linenAt, restSkeleton, type OpenFlat, type PlacedBed } from "../layout/index.ts";
import type { BodyTraffic } from "./body-parts.ts";
import type { TrafficItem } from "./scene-input.ts";
import { FlatPeople } from "./flat-people.ts";
import { FlatRoom } from "./flat-room.ts";
import { crowdFragment, crowdVertex } from "./library/shader.ts";
import { FlatTasks } from "./flat-tasks.ts";
import { FlatLayer } from "./flat-detail.ts";
import { poseResident, type ResidentDraw } from "./flat-rig.ts";
import { diningHeight } from "./flat-furniture.ts";
import { handProp, makeProp } from "./flat-props.ts";
import { loadResidentBody } from "./library/index.ts";
import type { HomeResident } from "./library/split.ts";

vi.mock("./library/index.ts", async importOriginal => ({
  ...await importOriginal<typeof import("./library/index.ts")>(), loadResidentBody: vi.fn(),
}));

vi.mock("./flat-body.ts", async original => ({ ...await original<object>(), residentClothes: vi.fn(async () => undefined) }));
const heads = vi.hoisted(() => ({ ready: false, made: 0, dropped: 0 }));
vi.mock("./heads/index.ts", () => ({ RealHeads: class {
  constructor() { heads.made++; }
  get ready() { return heads.ready; }
  load() {}
  failed() { return false; }
  emit() {}
  dispose() { heads.dropped++; }
} }));

const bed: PlacedBed = { id: "sleeper", at: [0, .31, -.34], heading: 0, scale: 1,
  cover: { id: "sleeper", edge: -1, length: 1.81, width: 1.84, height: .31, offset: -.34 } };

test("both residents are ready together, even off camera, and survive rebuilding the same floor", async () => {
  setRenderLook("detailed");
  const ready = new Set<string>(), released = new Set<string>();
  const load = vi.mocked(loadResidentBody);
  load.mockImplementation(async file => ({
    ready: () => ready.has(file), rows: { mesh: new Mesh() }, dispose: () => released.add(file),
  } as unknown as NonNullable<Awaited<ReturnType<typeof loadResidentBody>>>));
  const plan = { keeper: bed, berths: [bed], start: 452, replace: 562, habit: "make" as const };
  const flat: OpenFlat = { beds: [linenAt(plan, 460)], fixtures: [], near: true, lockdown: true };
  const layer = new FlatLayer(), base = new RawShaderMaterial(), objects: Object3D[] = [];
  const step = () => layer.prepare(flat, [], { pending: false }, 0);
  const oldPad = () => layer.visible(null, true)?.has("bedding/sleeper/pad");
  try {
    await vi.waitFor(() => assert.ok(step()));
    const room = step()!;
    room.emit(objects, base, {} as WebGLRenderer);
    await vi.waitFor(() => assert.deepEqual(load.mock.calls.map(args => args[0]).sort(), ["jumper-beige", "jumper-white"]));
    ready.add("jumper-white");
    await Promise.resolve();
    step();
    assert.ok(layer.pending && !oldPad() && !objects.length);
    ready.add("jumper-beige");
    await vi.waitFor(() => assert.equal(heads.made, 1));
    step();
    assert.ok(room.ready, "the room opens while the heads are still loading");
    assert.ok(!room.people.ready, "the detailed bodies wait for their own heads");
    assert.ok(!layer.pending, "a slow face does not hold up the flat");
    assert.ok(!room.fade.active, "the old figures keep their bedding until the couple can replace them");
    heads.ready = true;
    await vi.waitFor(() => assert.ok(step()?.ready));
    const clock = vi.spyOn(performance, "now").mockReturnValue(performance.now() + 251);
    assert.equal(step(), room);
    assert.ok(oldPad() && !layer.pending);
    flat.fixtures = [];
    flat.beds = structuredClone(flat.beds);
    assert.equal(step(), room);
    room.emit(objects, base, {} as WebGLRenderer);
    assert.ok(objects.length && oldPad() && room.ready);
    assert.equal(load.mock.calls.length, 2);
    assert.equal(released.size, 0);
    flat.near = false;
    step();
    assert.ok(layer.pending);
    const leftAt = performance.now() + 251;
    clock.mockReturnValue(leftAt);
    assert.equal(step(), room);
    assert.ok(!layer.pending && !oldPad());
    assert.equal(released.size, 0);
    // Re-entering soon reuses both loaded bodies without reloading.
    flat.near = true;
    assert.equal(step(), room);
    assert.equal(load.mock.calls.length, 2);
    // Staying far away past the keep window releases the room in small steps.
    flat.near = false;
    clock.mockReturnValue(leftAt + 100);
    step();
    clock.mockReturnValue(leftAt + 400);
    step();
    assert.equal(step(), undefined);
    assert.equal(released.size, 0);
    clock.mockReturnValue(leftAt + 20_000);
    let steps = 0;
    while (steps++ < 10 && released.size < 2) step();
    assert.equal(heads.dropped, 1);
    assert.ok(steps > 1 && steps <= 10);
    while (layer.pending && steps++ < 15) step();
    assert.equal(released.size, 2);
    assert.ok(!layer.pending);
  } finally { layer.dispose(); base.dispose(); vi.restoreAllMocks(); setRenderLook("current"); }
});

test("one head size from bed to chair to standing, and both idle soles planted", () => {
  const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
  const data = new Int16Array(67 * 8);
  for (const tall of [true, false]) {
    const sizes = [];
    for (const [kind, size] of [["standing", 1.47], ["seated", 1.44], ["standing", 1.19]] as const) {
      const draw: ResidentDraw = { id: bed.id, character: "", measures, rest: restSkeleton(kind, measures),
        legs: .385, metre: 1 / size, time: 0, blink: false, talk: 0,
        ...(kind === "seated" && { surfaces: { floor: -.01, seat: .305, top: .56 } }),
        ...(size === 1.19 && { sleep: bedMotion(bed.cover, bed.id, 420) }) };
      const scale = poseResident(data, draw, tall) * size;
      sizes.push(scale * Math.hypot(...data.slice(54 * 8, 54 * 8 + 4)) / 32767);
      if (size === 1.47) for (const joint of [61, 64])
        assert.ok(Math.abs((data[joint * 8 + 5]! * 4 / 32767 - (tall ? .003 : 0)) * scale) < .005);
    }
    assert.ok(Math.max(...sizes) / Math.min(...sizes) <= 1.01);
  }
  assert.equal(diningHeight("galley/chairs", .38), .45);
  assert.equal(diningHeight("galley/table", .63), .75);
  assert.ok(diningHeight("galley/table", .5305) >= .62);
});

test("each held activity has its own solid object", () => {
  const material = new RawShaderMaterial();
  for (const [kind, act, target] of [["chair", "read", "book"], ["desk", undefined, "laptop"],
    ["table", "tinker", "lamp"], ["sofa", "scroll", "phone"], ["sofa", "game", "controller"]] as const) {
    const name = handProp({ kind, act });
    assert.equal(name, target);
    const mesh = makeProp(name).mesh(material);
    assert.ok(mesh.geometry.getAttribute("position").count > 50);
    mesh.geometry.dispose();
  }
  material.dispose();
});

test("only who eats at the table has a fork", () => {
  assert.equal(handProp({ kind: "table" }), "fork");
  assert.equal(handProp({ kind: "table", act: "eat" }), "fork");
  assert.equal(handProp({ kind: "table", act: "sit" }), undefined);
});

test("a keeper without a custom character bends all body parts together for the sheet", () => {
  const plan = { keeper: bed, berths: [bed], start: 452, replace: 562, habit: "make" as const };
  const flat: OpenFlat = { beds: [linenAt(plan, 454)], fixtures: [], near: true, lockdown: false };
  const rest = restSkeleton("standing", { armZ: .118, legZ: .051, legR: .049, tune: .095 });
  const part = { id: bed.id, at: [0, 0, 0], scale: 1, mesh: { skin: { rest } } } as unknown as TrafficItem;
  const keeper = { body: { id: bed.id, rest: { kind: "stand", act: "linen" } } } as BodyTraffic;
  const tasks = new FlatTasks();
  const poses = tasks.update(flat, [keeper], [part, part], 1);
  assert.ok(tasks.tending.has(bed.id));
  assert.ok(poses[0]!.pose);
  assert.equal(poses[0]!.pose, poses[1]!.pose);
  tasks.update(flat, [], [part], 2);
  assert.equal(tasks.tending.size, 0);
});

test("when either near body cannot load, the old linen and old bodies stay without the new duvet", async () => {
  setRenderLook("detailed");
  const load = vi.mocked(loadResidentBody);
  const plan = { keeper: bed, berths: [bed], start: 452, replace: 562, habit: "make" as const };
  const renderer = { compileAsync: () => Promise.resolve() } as unknown as WebGLRenderer;
  for (const mode of ["both-blocked", "one-blocked"] as const) {
    load.mockReset();
    if (mode === "both-blocked") load.mockRejectedValue(new Error("blocked jumper"));
    else load.mockImplementation(async file => file === "jumper-white"
      ? ({ ready: () => true, rows: { mesh: new Mesh() }, dispose: () => {} } as unknown as NonNullable<Awaited<ReturnType<typeof loadResidentBody>>>)
      : Promise.reject(new Error("blocked beige")));
    for (const minute of [180, 1415]) {
      const flat: OpenFlat = { beds: [linenAt(plan, minute)], fixtures: [], near: true, lockdown: true };
      const layer = new FlatLayer(), base = new RawShaderMaterial(), objects: Object3D[] = [];
      const oldDuvet = { id: "duvet/sleeper" } as unknown as TrafficItem;
      const oldBody = { id: "sleeper" } as unknown as TrafficItem;
      const bodies = () => ({ traffic: [oldBody, oldDuvet], pending: false });
      try {
        await vi.waitFor(() => assert.ok(layer.prepare(flat, [], bodies(), 0)));
        const first = bodies();
        const room = layer.prepare(flat, [], first, 0)!;
        room.emit(objects, base, renderer);
        await vi.waitFor(() => assert.ok(room.people.failed));
        const clock = vi.spyOn(performance, "now").mockReturnValue(performance.now() + 500);
        const after = bodies();
        layer.prepare(flat, [], after, 0);
        objects.length = 0;
        room.emit(objects, base, renderer);
        assert.equal(room.ready, false, `${mode} at ${minute}: room stays unready`);
        assert.equal(layer.pending, false, `${mode} at ${minute}: stops spinning`);
        assert.equal(objects.length, 0, `${mode} at ${minute}: emits no new duvet`);
        assert.ok(!layer.visible(null, true)?.has("bedding/sleeper/pad"));
        assert.ok(!layer.visible(null, true)?.has("bedding/sleeper/sheet"));
        assert.ok(after.traffic.some(item => (item as { id?: string }).id === "duvet/sleeper"));
        assert.ok(after.traffic.some(item => (item as { id?: string }).id === "sleeper"));
        clock.mockRestore();
      } finally {
        layer.dispose();
        base.dispose();
      }
    }
  }
  vi.restoreAllMocks();
  setRenderLook("current");
});

test("Berlin pilot residents load their own library bodies on demand and release every body when leaving the home", async () => {
  setRenderLook("detailed");
  const ready = new Set<string>(), released = new Set<string>();
  const load = vi.mocked(loadResidentBody);
  load.mockReset();
  load.mockImplementation(async file => ({
    ready: () => ready.has(file), rows: { mesh: new Mesh() }, dispose: () => released.add(file),
    metrics: { eyeX: .03, eyeY: 1.64, eyeZ: .09, eyeRx: .027, eyeRy: .018, neckY: 1.5, skullY: 1.65, skullZ: .02, skullR: .097, ratio: 1, ankleX: .19, child: false, hatted: false },
  } as unknown as NonNullable<Awaited<ReturnType<typeof loadResidentBody>>>));
  const solo: PlacedBed = { id: "jonas", at: [0, .31, .32], heading: 0, scale: .77,
    cover: { id: "jonas", edge: 1, length: 1.81, width: 1.35, height: .31, offset: .32 } };
  const soloPlan = { keeper: solo, berths: [solo], start: 452, replace: 562, habit: "make" as const };
  const flat: OpenFlat = { beds: [linenAt(soloPlan, 180)], fixtures: [], near: true, lockdown: false, residents: true };
  const roster = new Map<string, HomeResident>([["jonas", {
    id: "jonas", child: true, skin: [.74, .56, .45], hair: [.32, .22, .14],
    choice: { person: { id: "blazer-jeans-child", sex: "m", kind: "c" }, size: 1.1, inks: [0, 0, 0, 0] },
  } as unknown as HomeResident]]);
  const layer = new FlatLayer(), base = new RawShaderMaterial(), objects: Object3D[] = [];
  const step = (r: ReadonlyMap<string, HomeResident> = roster) => layer.prepare(flat, [], { pending: false }, 0, r, []);
  try {
    await vi.waitFor(() => assert.ok(step()));
    const room = step()!;
    room.emit(objects, base, {} as WebGLRenderer);
    assert.deepEqual(load.mock.calls.map(args => args[0]), ["blazer-jeans-child"]);
    assert.equal(room.ready, false);
    ready.add("blazer-jeans-child");
    await vi.waitFor(() => assert.ok(step()?.ready));
    // Floor change removes Jonas from roster -> immediate dispose of resident body.
    step(new Map());
    room.emit(objects, base, {} as WebGLRenderer);
    assert.ok(released.has("blazer-jeans-child"), "removed resident body disposed immediately");
    // Re-entering loads again and disposing layer releases everything.
    released.clear();
    step(roster);
    room.emit(objects, base, {} as WebGLRenderer);
    await vi.waitFor(() => assert.ok(step()?.ready));
    layer.dispose();
    assert.ok(released.has("blazer-jeans-child"), "closing home releases resident GPU resources");
  } finally { layer.dispose(); base.dispose(); vi.restoreAllMocks(); setRenderLook("current"); }
});

test("a resident's eyes really close: the shader of the body gets the shut lids in bed and on a blink, and open eyes after", async () => {
  const load = vi.mocked(loadResidentBody), made = new Map<string, Mesh<BufferGeometry, RawShaderMaterial>>();
  load.mockReset();
  load.mockImplementation(async file => {
    const mesh = new Mesh(new BufferGeometry(), new RawShaderMaterial({ vertexShader: crowdVertex(true), fragmentShader: crowdFragment(true) }));
    made.set(file, mesh);
    return { ready: () => true, rows: { mesh, begin() {}, add() {}, send() {} }, dispose() {} } as unknown as NonNullable<Awaited<ReturnType<typeof loadResidentBody>>>;
  });
  const people = new FlatPeople(), measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 }, flat: OpenFlat = { beds: [], fixtures: [], near: true, lockdown: true };
  const lids = (blink: boolean, sleep?: ReturnType<typeof bedMotion>) => {
    const character = { id: bed.id, character: "almagro/mara", measures, rest: restSkeleton("standing", measures), legs: .385, metre: .709, time: 0, blink, talk: 0 };
    const item = { id: bed.id, at: [0, .31, 0], turn: [0, 1], scale: 1, roomLight: 4, character } as unknown as TrafficItem;
    assert.equal(people.update([item], new Map(sleep ? [[bed.id, sleep]] : []), 1, flat).length, 0, "the near body is drawn");
    return made.get("jumper-white")!.material.uniforms["eyelids"]!.value as number;
  };
  try {
    people.load(new RawShaderMaterial(), {} as WebGLRenderer);
    await vi.waitFor(() => assert.ok(people.ready));
    assert.deepEqual([lids(false), lids(true), lids(false), lids(true, bedMotion(bed.cover, bed.id, 180))], [0, 1, 0, 1]);
  } finally { people.dispose(); for (const mesh of made.values()) { mesh.geometry.dispose(); mesh.material.dispose(); } vi.restoreAllMocks(); }
});

test("both residents follow the room light across evening, sleep and daylight seeks", async () => {
  const room = new FlatRoom(), base = new RawShaderMaterial(), { people } = room;
  const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
  const items = ["almagro/mara", "almagro/julian"].map(id => ({
    id, at: [0, .31, 0], turn: [0, 1], scale: 1, roomLight: 4,
    character: { id, character: id, measures, rest: restSkeleton("standing", measures), legs: .385, metre: .709, time: 0, blink: false, talk: 0 },
  } as unknown as TrafficItem));
  const plan = { keeper: bed, berths: [bed], start: 452, replace: 562, habit: "make" as const };
  const floor: OpenFlat["floor"] = { ceiling: 2, partitions: [], passages: [], frame: {
    x: 0, z: 0, yaw: 0, levels: [0, 2], rings: [[[-2, -2], [2, -2], [2, 2], [-2, 2]]],
    layout: { scale: 1, room: [4, 4], rows: 1, hall: [-1, 1], hallRun: [-2, 2], stairX: -2 },
  } };
  const load = vi.mocked(loadResidentBody).mockReset();
  load.mockImplementation(async (_, uniforms) => {
    const layers = [0, 1].map(() => new RawShaderMaterial({ uniforms: { ...uniforms }, vertexShader: crowdVertex(true), fragmentShader: crowdFragment(true) }));
    const mesh = new Mesh(new BufferGeometry(), layers);
    return { ready: () => true, rows: { mesh, begin() {}, add() {}, send() {} },
      dispose() { mesh.geometry.dispose(); layers.forEach(layer => layer.dispose()); } } as unknown as NonNullable<Awaited<ReturnType<typeof loadResidentBody>>>;
  });
  const before = heads.ready;
  heads.ready = true;
  try {
    for (const [minute, lamps] of [[1200, 1], [180, 0], [545, 1], [1200, 1], [545, 1]] as const) {
      const flat: OpenFlat = { beds: [linenAt(plan, minute)], fixtures: [], floor, near: true, lockdown: true };
      room.prepare(flat);
      room.emit([], base, {} as WebGLRenderer);
      const { surface } = room;
      assert.ok(surface.uniforms.homeField);
      surface.uniforms.homeLamps!.value = lamps;
      await vi.waitFor(() => assert.ok(people.ready));
      assert.equal(people.update(items, new Map(), 0, flat).length, 0);
      const list: Object3D[] = [];
      people.emit(list, surface);
      const bodies = list.filter((m): m is Mesh<BufferGeometry, RawShaderMaterial[]> => m instanceof Mesh && Array.isArray(m.material));
      assert.equal(bodies.length, 2);
      for (const body of bodies) for (const layer of body.material) {
        for (const key of ["homeLamps", "homeField"]) assert.equal(layer.uniforms[key], surface.uniforms[key], key + " at minute " + minute);
      }
    }
    assert.equal(load.mock.calls.length, 2);
  } finally { room.dispose(); base.dispose(); heads.ready = before; }
});
