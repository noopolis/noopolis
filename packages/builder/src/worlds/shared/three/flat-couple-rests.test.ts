// The room of the couple on a page that paints only when it is asked to. Whichever of its programs or first drawings fails, the
// page comes to rest, everything else gets ready meanwhile, and the room opens as soon as the bad one works.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BufferGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, RawShaderMaterial, type Object3D, type Scene, type WebGLRenderer } from "three";
import { clearRetryPause, onRetryWake, setRenderLook } from "../../core/index.ts";
import { linenAt, type OpenFlat, type PlacedBed, type PlacedFixture } from "../layout/index.ts";
import { FlatLayer } from "./flat-detail.ts";
import type { FlatRoom } from "./flat-room.ts";
import { notifyLibrary, onLibraryLoaded } from "./library/frame.ts";
import { cardOf } from "./library/pictures-test-support.ts";

const own = vi.hoisted(() => ({ bodies: [] as { file: string; mesh: Mesh; back: number }[], file: (() => true) as (name: string) => boolean, headsIn: false, headDrawn: false }));
vi.mock("./flat-body.ts", async original => ({ ...await original<object>(), residentClothes: async () => undefined }));
vi.mock("./library/index.ts", async (original) => ({ ...await original<object>(), loadResidentBody: async (file: string) => {
  const made = { file, mesh: new Mesh(new BufferGeometry(), new RawShaderMaterial()), back: 0 }; own.bodies.push(made);
  if (!own.file(file)) { made.back++; throw new Error("no file"); }
  return { ready: () => true, rows: { mesh: made.mesh, geometry: made.mesh.geometry, count: 1, begin() {}, add() {}, send() {} }, dispose() { made.back++; } };
} }));
// Like the real ones they ask for a frame when they are in, and for one when their first pictures are drawn.
vi.mock("./heads/index.ts", () => ({ RealHeads: class {
  get ready() { return own.headDrawn; }
  warmStep() { const work = !own.headDrawn; own.headDrawn = true; if (work) notifyLibrary(); return work; }
  load() { own.headsIn = true; own.headDrawn = false; notifyLibrary(); } failed() { return false; } emit() {} dispose() {}
} }));

const bed: PlacedBed = { id: "sleeper", at: [0, .31, .32], heading: 0, scale: .77, cover: { id: "sleeper", edge: 1, length: 1.81, width: 1.35, height: .31, offset: .32 } };
const place = (name: string, x: number): PlacedFixture => ({ id: name, name, at: [x, 1, 0], heading: 0, scale: [1, .71, 1] });
const JUMPERS = ["jumper-beige", "jumper-white"];
type Thing = "keepsake" | "body" | "fade" | "other";
type Fault = "compile throws" | "drawing throws" | "hangs";

const pages: { close(): void }[] = [];
/** `times`: how often the first of that kind fails. */
function open(thing?: Thing, fault?: Fault, times = Infinity) {
  const layer = new FlatLayer(), base = new RawShaderMaterial(), eye = new PerspectiveCamera(), guest = new Group().add(new Mesh(new BufferGeometry(), new MeshStandardMaterial()), new Mesh(new BufferGeometry(), new MeshStandardMaterial())), late: (() => void)[] = [], cut: unknown[] = [];
  let flat: OpenFlat = { beds: [linenAt({ keeper: bed, berths: [bed], start: 452, replace: 562, habit: "make" }, 180)], fixtures: [place("dining-table", 3), place("cooker-60", 1), place("basin", 5)], near: true, lockdown: true };
  const asked: Record<Thing, Object3D[]> = { keepsake: [], body: [], fade: [], other: [] }, drawn: Record<Thing, Object3D[]> = { keepsake: [], body: [], fade: [], other: [] };
  let keepsake: Object3D | undefined, bad: Object3D | undefined, left = times;
  const kindOf = (what: Object3D): Thing => what.parent === guest ? "fade" : own.bodies.some(({ mesh }) => mesh === what) ? "body" : what === (keepsake ??= what) ? "keepsake" : "other";
  const fails = (kind: Fault, of: Thing, what: Object3D): boolean => {
    if (kind !== fault || of !== thing || !left || (of !== "body" && (bad ??= what) !== what)) return false;
    if (of === "body" && own.bodies.find(({ mesh }) => mesh === what)!.file !== JUMPERS[0]) return false;
    left--; return true;
  };
  const card: WebGLRenderer = Object.assign(cardOf({}), { getScissor: (v: unknown) => v, getScissorTest: () => false, setScissor: () => {}, setScissorTest: () => {},
    compileAsync: ({ children }: Scene) => {
      const what = children.at(-1)!, of = kindOf(what); asked[of].push(what);
      if (fails("compile throws", of, what)) throw new Error("no compiler");
      return fails("hangs", of, what) ? new Promise<void>((done) => { late.push(done); }) : Promise.resolve();
    },
    render: ({ children }: Scene) => { const what = children.at(-1)!, of = kindOf(what); if (fails("drawing throws", of, what)) throw new Error("no drawing"); drawn[of].push(what); } });
  let next: ReturnType<typeof setTimeout> | undefined, room: FlatRoom | undefined;
  const shares: number[] = [];
  const queue = (): void => { next ??= setTimeout(paint, 16); };
  const paint = (): void => {
    next = undefined; page.paints++;
    room = layer.prepare(flat, [], { pending: false }, 0);
    shares.push(room?.fade.near.value ?? 0);
    try {
      if (room && !room.ready) { room.mask("guest", guest); room.emit([], base, card); }
      room?.prime(card, eye);
    } catch (e) { cut.push(e); }
    if (layer.pending) queue();
  };
  const stops = [onLibraryLoaded(queue), onRetryWake(queue)];
  const page = { paints: 0, shares, queue, leave() { flat = { ...flat, near: false }; queue(); }, asked, drawn, late, cut, get room() { return room!; }, close(): void { for (const stop of stops) stop(); clearTimeout(next); layer.dispose(); base.dispose(); } };
  pages.push(page); queue();
  return page;
}
const pass = async (ms: number): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
const paintsIn = async (page: { paints: number }, ms: number): Promise<number> => { const { paints } = page; await pass(ms); return page.paints - paints; };
/** Loading the modules of the room and of the heads takes real time. */
const comes = async (done: () => boolean): Promise<void> => { await vi.waitFor(() => { expect(done()).toBe(true); }, 5000); };

beforeEach(() => { setRenderLook("detailed"); Object.assign(own, { bodies: [], file: () => true, headsIn: false, headDrawn: false }); vi.useFakeTimers(); });
afterEach(async () => {
  for (const page of pages.splice(0)) page.close();
  await pass(0); clearRetryPause(); expect(own.bodies.map(({ back }) => back), "each body given back once").toEqual(own.bodies.map(() => 1));
  expect(vi.getTimerCount()).toBe(0); vi.useRealTimers(); setRenderLook("current");
});

it("opens where all is well, and rests", async () => {
  const page = open(); await comes(() => !!page.room?.ready); await pass(1000);
  expect(page.cut).toEqual([]); expect(page.asked.keepsake).toHaveLength(1); expect(page.drawn.body).toHaveLength(2); expect(page.drawn.fade).toHaveLength(2);
  expect(await paintsIn(page, 30_000)).toBe(0);
});

it("changes from stand-ins to both residents in one frame on the first visit", async () => {
  const page = open();
  await comes(() => page.room?.fade.near.value === 1);
  const first = page.shares.findIndex(share => share > 0);
  expect(first).toBeGreaterThan(0);
  expect(new Set(page.shares.slice(first))).toEqual(new Set([1]));
  expect(page.cut).toEqual([]);
});

it("shows both before exit shaders finish and leaves immediately if one is still compiling", async () => {
  const page = open("fade", "hangs");
  await comes(() => page.late.length === 1);
  expect(page.room.fade.near.value).toBe(1);
  expect(page.drawn.fade).toEqual([]);
  page.leave();
  await pass(16);
  expect(page.room.fade.near.value).toBe(0);
  expect(page.room.fade.active).toBe(false);
  expect(page.cut).toEqual([]);
});

it("keeps the close pair visible when a turn brings another distant figure into view", async () => {
  const page = open();
  await comes(() => page.room?.fade.near.value === 1);
  const visitor = new Mesh(new BufferGeometry(), new MeshStandardMaterial());
  page.shares.length = 0;
  page.room.mask("visitor", visitor);
  page.queue();
  await pass(1000);
  expect(new Set(page.shares)).toEqual(new Set([1]));
  expect(page.room.fade.warming).toBe(false);
  expect(page.cut).toEqual([]);
  visitor.geometry.dispose(); visitor.material.dispose();
});

it("does no more compilation or warm steps on steady turns", async () => {
  const page = open();
  await comes(() => page.room?.fade.near.value === 1 && !page.room.fade.warming);
  const people = vi.spyOn(page.room.people, "warmStep"), fade = vi.spyOn(page.room.fade, "warmStep");
  const calls = Object.values(page.asked).flat().length;
  for (let frame = 0; frame < 60; frame++) {
    page.queue();
    await pass(16);
  }
  expect(people).not.toHaveBeenCalled();
  expect(fade).not.toHaveBeenCalled();
  expect(Object.values(page.asked).flat()).toHaveLength(calls);
  expect(page.cut).toEqual([]);
});

const things: readonly Thing[] = ["keepsake", "body", "fade"], faults: readonly Fault[] = ["compile throws", "drawing throws", "hangs"];
describe.each(things)("a bad %s", (thing) => {
  it.each(faults)("lets the page rest and holds back nobody else: %s", async (fault) => {
    const page = open(thing, fault); await comes(() => page.asked[thing].length > 0 && own.headsIn); await pass(40_000);
    expect(page.cut, "no frame is cut off").toEqual([]); expect(page.room.ready).toBe(thing === "fade"); expect(page.room.resting).toBe(true);
    expect(await paintsIn(page, 120_000), "of 7500 frames").toBeLessThanOrEqual(24);
    expect(page.asked[thing].length, "tried less and less").toBeLessThanOrEqual(12); if (fault === "hangs") expect(page.late.length, "never more than two that hang").toBeLessThanOrEqual(2);
    if (thing !== "keepsake") expect(page.drawn.keepsake).toHaveLength(1);
    expect(new Set(page.drawn.body).size, "the bodies who are well").toBe(thing === "body" ? 1 : 2);
    expect(own.headDrawn, "the heads").toBe(true); if (thing !== "fade") expect(page.drawn.fade, "the fade").toHaveLength(2);
  });
  it.each(faults)("opens the room by itself once it works: %s", async (fault) => {
    const page = open(thing, fault, 1); await comes(() => page.asked[thing].length > 0 && own.headsIn); await pass(16_000);
    if (fault === "hangs" && thing !== "body") { expect(page.room.ready).toBe(thing === "fade"); page.late[0]!(); }
    await pass(8000); expect(page.cut).toEqual([]); expect(page.room.ready).toBe(true); expect(page.room.resting).toBe(false);
    await pass(1000); expect(await paintsIn(page, 30_000)).toBe(0);
  });
});

it("asks again for one of the couple whose file did not come, and keeps the other", async () => {
  let refused = 2; own.file = (name) => name !== JUMPERS[0] || !refused || !refused--;
  const page = open(); await comes(() => own.bodies.length > 1); await pass(4000);
  expect(page.room.ready).toBe(false); expect(own.bodies, "one try each before the pause ends").toHaveLength(2);
  await comes(() => own.headsIn); await pass(14_000); expect(page.room.ready).toBe(true); expect(own.bodies.map(({ file }) => file).sort()).toEqual([JUMPERS[0], JUMPERS[0], JUMPERS[0], JUMPERS[1]]);
  await pass(1000); expect(await paintsIn(page, 30_000)).toBe(0);
});
