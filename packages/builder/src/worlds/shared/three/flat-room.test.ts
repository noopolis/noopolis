// The things of a furnished room that get their programs ahead of the first visit, one after the other: whichever of them fails,
// the room neither cuts a frame off nor stops at it for good. A room with a kitchen; its two people are always on their way.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Mesh, PerspectiveCamera, RawShaderMaterial, type Object3D, type Scene, type WebGLRenderer } from "three";
import { clearRetryPause } from "../../core/index.ts";
import { linenAt, type OpenFlat, type PlacedBed, type PlacedFixture } from "../layout/index.ts";
import { FlatRoom } from "./flat-room.ts";
import { onLibraryLoaded } from "./library/frame.ts";
import { cardOf } from "./library/pictures-test-support.ts";

vi.mock("./library/index.ts", async (original) => ({ ...await original<object>(), loadResidentBody: () => new Promise(() => {}) }));
// Also their own clothes and heads: a file read from the disk takes real time and would tell the page of itself at any moment.
vi.mock("#real-heads", () => ({ loadHeadFile: () => new Promise(() => {}) }));

const bed: PlacedBed = { id: "sleeper", at: [0, .31, .32], heading: 0, scale: .77, cover: { id: "sleeper", edge: 1, length: 1.81, width: 1.35, height: .31, offset: .32 } };
const place = (name: string, x: number): PlacedFixture => ({ id: name, name, at: [x, 1, 0], heading: 0, scale: [1, .71, 1] });
const flat: OpenFlat = { beds: [linenAt({ keeper: bed, berths: [bed], start: 452, replace: 562, habit: "make" }, 180)],
  fixtures: [place("dining-table", 3), place("cooker-60", 1), place("basin", 5)], near: true, lockdown: true };
type Fault = "throws" | "hangs" | "no drawing" | undefined;

/** `fault`: how the first try of the thing with that number ends. */
function visit(number = -1, fault?: Fault) {
  const room = new FlatRoom(), base = new RawShaderMaterial(), eye = new PerspectiveCamera(), asked: Object3D[] = [], drawn: Object3D[] = [], late: (() => void)[] = [];
  let spent = false;
  const fails = (kind: Fault, n: number): boolean => { const now = !spent && kind === fault && n === number; spent ||= now; return now; };
  const card: WebGLRenderer = Object.assign(cardOf({}), { getScissor: (v: unknown) => v, getScissorTest: () => false, setScissor: () => {}, setScissorTest: () => {},
    compileAsync: ({ children: [what] }: Scene) => {
      const n = asked.push(what!) - 1;
      if (fails("throws", n)) throw new Error("no compiler");
      return fails("hangs", n) ? new Promise<void>((done) => { late.push(done); }) : Promise.resolve();
    },
    render: ({ children: [what] }: Scene) => { if (fails("no drawing", drawn.length)) throw new Error("no drawing"); drawn.push(what!); } });
  room.prepare(flat);
  return { room, asked, drawn, late, frames: async (count = 60) => { for (let i = 0; i < count; i++) { room.emit([], base, card); room.prime(card, eye); await vi.advanceTimersByTimeAsync(16); } },
    leave: () => { room.dispose(); base.dispose(); } };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { clearRetryPause(); expect(vi.getTimerCount()).toBe(0); vi.useRealTimers(); });

async function things(): Promise<number> {
  const well = visit(); await well.frames(); expect(well.room.resting).toBe(false); well.leave();
  expect(well.drawn).toEqual(well.asked); expect(new Set(well.drawn).size).toBe(well.drawn.length); expect(well.drawn.length, "a table setting, a mattress, the fittings and a board").toBeGreaterThanOrEqual(4);
  return well.drawn.length;
}

it.each(["throws", "no drawing"] as const)("rests at whichever of its things fails and goes on with it after the pause: %s", async (fault) => {
  const all = await things();
  for (let i = 0; i < all; i++) {
    const { room, asked, drawn, frames, leave } = visit(i, fault);
    await frames(); expect(room.resting).toBe(true); expect(room.ready).toBe(false); expect(drawn).toHaveLength(i); expect(asked, "one try in the pause").toHaveLength(i + 1);
    await vi.advanceTimersByTimeAsync(5000); expect(room.resting).toBe(false);
    await frames(); expect(drawn).toHaveLength(all); expect(asked).toHaveLength(all + 1); expect(asked[i + 1]).toBe(asked[i]); leave();
  }
});

it("waits for whichever of its things hangs without asking again, and tells the page once when it comes", async () => {
  const all = await things();
  for (let i = 0; i < all; i++) {
    const { room, asked, drawn, late, frames, leave } = visit(i, "hangs"); let news = 0;
    await frames(); expect(room.resting).toBe(false); await vi.advanceTimersByTimeAsync(15_000); await frames();
    expect(room.resting).toBe(true); expect(asked).toHaveLength(i + 1); expect(drawn).toHaveLength(i);
    const stop = onLibraryLoaded(() => { news++; });
    late[0]!(); await vi.advanceTimersByTimeAsync(0); stop(); expect(news).toBe(1);
    await frames(); expect(drawn).toHaveLength(all); expect(asked).toHaveLength(all); leave();
  }
});

it("hears nothing of a thing that comes after the room was left", async () => {
  const { late, frames, leave } = visit(0, "hangs"); let news = 0;
  await frames(); await vi.advanceTimersByTimeAsync(15_000); leave(); const stop = onLibraryLoaded(() => { news++; });
  late[0]!(); await vi.advanceTimersByTimeAsync(60_000); stop(); expect(news).toBe(0);
});

it("a new floor mesh replaces the old table while the same room stays open", () => {
  const room = new FlatRoom(), material = new RawShaderMaterial();
  const figures = new Map([["galley/table", [[0, 3] as const]]]);
  const draw = (vertices: Float32Array) => {
    room.prepare({ ...flat });
    room.dining.add(vertices, figures, flat);
    const list: Object3D[] = [];
    room.dining.emit(list, material);
    expect(list).toHaveLength(1);
    expect(list[0]).toBeInstanceOf(Mesh);
    return list[0] as Mesh;
  };
  const vertices = new Float32Array(18), first = draw(vertices);
  const dropped = vi.fn();
  first.geometry.addEventListener("dispose", dropped);
  expect(draw(vertices)).toBe(first);
  expect(draw(vertices.slice())).not.toBe(first);
  expect(dropped).toHaveBeenCalledOnce();
  room.dispose(); material.dispose();
});

it("applies the current chair slide on the first frame of a replacement floor mesh", () => {
  const room = new FlatRoom(), material = new RawShaderMaterial();
  const figures = new Map([["galley/chairs", [[0, 6] as const]]]);
  const draw = () => {
    room.prepare({ ...flat });
    room.dining.move([]);
    const vertices = new Float32Array(36);
    for (let i = 0; i < 6; i++) vertices[i * 6] = i < 3 ? -1 : 1;
    room.dining.add(vertices, figures, flat);
    const list: Object3D[] = [];
    room.dining.emit(list, material);
    expect(list).toHaveLength(1);
    const attr = (list[0] as Mesh).geometry.getAttribute("position");
    expect(attr.getX(0)).toBeCloseTo(-1 - .3 * .71);
    expect(attr.getX(3)).toBeCloseTo(1 + .3 * .71);
  };
  draw(); draw();
  room.dispose(); material.dispose();
});
