import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Matrix4, Mesh, Vector3, type Object3D, type WebGLRenderer } from "three";
import { onLibraryLoaded } from "../library/frame.ts";
import { RealHeads, type Wearer } from "./real-heads.ts";

// What is on the card, by the name of its file. The heads themselves need a real graphics card.
const card = vi.hoisted(() => ({ wake: vi.fn(), light: vi.fn(), held: [] as string[], asked: [] as string[], wait: new Map<string, () => void>(), missing: new Set<string>(), stages: 0, pictures: new Set<object>(), bad: false }));
vi.mock("#real-heads", () => ({ loadHeadFile: async (name: string) => {
  card.asked.push(name);
  if (card.missing.has(name)) return undefined;
  await new Promise<void>((done) => { card.wait.set(name, done); });
  return name;
} }));
vi.mock("./file.ts", () => ({ readHead: async (name: string) => name }));
vi.mock("./model.ts", () => ({ headModel: async (name: string) => name }));
vi.mock("./head.ts", () => ({ Head: class {
  readonly name: string;
  constructor(_: unknown, name: string) { this.name = name; card.held.push(name); }
  async build() {} wake() { card.wake(); } setPose() {} setLight(_: unknown, mix: number) { card.light(mix); } prepare() { if (card.bad) throw new Error("no drawing"); }
  dispose() { card.held.splice(card.held.indexOf(this.name), 1); }
} }));
vi.mock("./stage.ts", async () => { const three = await import("three"); return { Stage: class {
  readonly shown = new three.Vector2(0, 1); readonly meshes = [new three.Mesh(), new three.Mesh()];
  constructor() { card.stages++; }
  paint() { card.pictures.add(this); } release() { card.pictures.delete(this); } dispose() { this.release(); card.stages--; }
} }; });

const wearer = (): Wearer => {
  const data = new Int16Array(67 * 8);
  for (let bone = 0; bone < 67; bone++) data[bone * 8 + 3] = 32767;
  return { id: "someone", character: "almagro/mara", data, at: [0, 0, 0], ahead: 1, across: 0, size: 1, blink: false, asleep: false, busy: false, talk: 0, gone: { value: 0 }, tone: new Vector3(1, 1, 1) };
};
const room = (away: number) => ({ skyEye: { value: [away, 1.55, 0, 1] }, nightGlow: { value: 0 }, sunDir: { value: [.3, .8, -.5] }, sunAmbient: { value: [.5, .5, .5] }, sunColor: { value: [.6, .6, .5] },
  daylightGain: { value: [1, 1, 1] }, sunShadowParams: { value: [1, 0, 0, 0] }, roomCount: { value: 0 }, roomLights: { value: [] }, view: { value: new Matrix4() } });
const arrive = async (name: string): Promise<void> => { await vi.waitFor(() => expect(card.wait.has(name)).toBe(true)); card.wait.get(name)!(); card.wait.delete(name); await new Promise((done) => { setImmediate(done); }); };

describe("the levels of a head", () => {
  let now = 0;
  const heads = (): RealHeads => new RealHeads({} as WebGLRenderer);
  const draw = (all: RealHeads, w: Wearer, away: number): number => { const list: Object3D[] = []; now += 16; all.emit(list, [w], room(away), now / 1000, false); expect(list.every((o) => o instanceof Mesh)).toBe(true); if (list[0]) (list[0].onBeforeRender as (r: unknown) => void)(frame); return list.length / 2; };
  const frame = { getRenderTarget: () => ({ width: 1920, height: 1080 }), setRenderTarget() {}, autoClear: true };
  beforeEach(() => { card.held.length = card.asked.length = 0; card.wait.clear(); card.missing.clear(); card.pictures.clear(); card.stages = 0; now = 1000; vi.spyOn(performance, "now").mockImplementation(() => now); });

  it("lights faces immediately after a switch or seek but eases through steady daylight", async () => {
    const all = heads(), w = wearer(), lamps = { value: 0 };
    const uniforms = { ...room(9), homeLamps: lamps };
    all.load(["almagro/mara"]);
    await arrive("woman-a-middle");
    await vi.waitFor(() => expect(all.ready).toBe(true));
    card.light.mockClear(); card.wake.mockClear();
    for (const [minute, setting] of [[180, 0], [180.5, 0], [181, 1], [182, 1], [435, 1], [435, 1], [180, 1], [180, 0]] as const) {
      lamps.value = setting;
      all.emit([], [w], uniforms, (now += 16) / 1000, true, minute);
    }
    all.dispose();
    expect(card.wake).toHaveBeenCalledTimes(5);
    expect(card.light.mock.calls.flat()).toEqual([1, .2, 1, .2, 1, .2, 1, 1]);
  });

  it("shows the middle head of the same person from the first picture, then the near one, and never another face", async () => {
    const all = heads(), w = wearer();
    all.load(["almagro/mara"]);
    expect(all.ready).toBe(false);
    await arrive("woman-a-middle");
    await vi.waitFor(() => expect(all.ready).toBe(true));
    expect(draw(all, w, 9)).toBe(1); // no dissolve out of the head of the library
    expect(w.gone.value).toBe(1);
    expect(card.asked).toEqual(["woman-a-middle"]); // the near one is not asked for from afar
    draw(all, w, 1);
    await arrive("woman-a-near");
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) { seen.add(draw(all, w, 1)); expect(w.gone.value).toBe(1); }
    expect([...seen].sort()).toEqual([1, 2]); // both during the dissolve, one before and after
    expect(draw(all, w, 1)).toBe(1);
    expect(card.pictures.size).toBe(1); // one large picture a head, however many levels wait on the card
    for (let i = 0; i < 60; i++) { draw(all, w, 6); expect(w.gone.value).toBe(1); }
    expect(card.pictures.size).toBe(1);
    expect(card.asked).toEqual(["woman-a-middle", "woman-a-near"]);
    now += 16000; draw(all, w, 6); draw(all, w, 6);
    expect(card.held).toEqual(["woman-a-middle"]); // the large one leaves the card some time after the visitor has stepped back
    // While he stays close the middle one leaves instead, and the near one waits for it when he steps back.
    draw(all, w, 1); await arrive("woman-a-near");
    for (let i = 0; i < 60; i++) draw(all, w, 1);
    now += 16000; draw(all, w, 1); draw(all, w, 1);
    expect(card.held).toEqual(["woman-a-near"]);
    expect([draw(all, w, 6), w.gone.value]).toEqual([1, 1]);
    await arrive("woman-a-middle");
    for (let i = 0; i < 60; i++) expect(draw(all, w, 6)).toBeGreaterThan(0);
    now += 16000; draw(all, w, 6); draw(all, w, 6);
    expect(card.held).toEqual(["woman-a-middle"]);
    all.dispose();
  });

  it("shows both faces from the normal overhead camera without loading the closest level", async () => {
    const all = heads(), list: Object3D[] = [], one = wearer(), two = { ...wearer(), character: "almagro/julian" };
    all.load([one.character, two.character]);
    await arrive("woman-a-middle"); await arrive("man-b-middle");
    await vi.waitFor(() => expect(all.ready).toBe(true));
    all.emit(list, [one, two], { ...room(0), skyEye: { value: [0, 0, 0, 0] }, skyFront: { value: [0, .6, .8] } }, 1, true);
    expect(list).toHaveLength(4);
    expect([one.gone.value, two.gone.value]).toEqual([1, 1]);
    expect(card.asked).toEqual(["woman-a-middle", "man-b-middle"]);
    all.dispose();
  });

  it("draws its first pictures before it counts as ready, and gives the target of the frame back", async () => {
    const targets: unknown[] = [], frame = {}, all = new RealHeads({ compileAsync: async () => {}, getRenderTarget: () => frame, setRenderTarget: (t: unknown) => { targets.push(t); } } as unknown as WebGLRenderer);
    all.load(["almagro/mara"]);
    await arrive("woman-a-middle");
    await vi.waitFor(() => expect(all.warming).toBe(true));
    expect(all.warmStep()).toBe(true);
    expect(all.warming).toBe(false);
    expect(targets).toEqual([frame]);
    expect(all.ready).toBe(true);
    expect(all.warmStep()).toBe(false);
    all.dispose();
  });

  it("keeps the head of the library when the file does not come", async () => {
    card.missing.add("woman-a-middle");
    const all = heads(), w = wearer();
    all.load(["almagro/mara"]);
    await vi.waitFor(() => expect(all.ready).toBe(true));
    expect(all.failed("almagro/mara")).toBe(true);
    expect(draw(all, w, 1)).toBe(0);
    expect(w.gone.value).toBe(0);
    expect(card.asked).toEqual(["woman-a-middle"]);
    all.dispose();
  });

  it("leaves nothing on the card after 20 visits, also when a file arrives after the visitor has left", async () => {
    for (let visit = 0; visit < 20; visit++) {
      const all = heads(), w = wearer(), hasty = visit % 3 === 2;
      all.load(["almagro/mara", "almagro/julian"]);
      if (!hasty) {
        await arrive("woman-a-middle"); await arrive("man-b-middle");
        draw(all, w, 1);
        if (visit % 2) await arrive("woman-a-near");
        for (let i = 0; i < 40; i++) draw(all, w, 1);
        expect(card.held.length).toBe(visit % 2 ? 3 : 2);
      }
      all.dispose();
      for (const name of [...card.wait.keys()]) await arrive(name);
      expect(card.held).toEqual([]);
      expect(card.stages).toBe(0);
    }
  });
});

describe("a head that fails", () => {
  const frame = {}, targets: unknown[] = [], made: RealHeads[] = [], news = vi.fn();
  let stop = (): void => {};
  const heads = (program: () => Promise<void> = async () => {}): RealHeads => {
    const all = new RealHeads({ compileAsync: program, getRenderTarget: () => frame, setRenderTarget: (t: unknown) => { targets.push(t); } } as unknown as WebGLRenderer);
    made.push(all); all.load(["almagro/mara"]); return all;
  };
  beforeEach(() => { vi.restoreAllMocks(); vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] }); card.held.length = card.asked.length = targets.length = 0; card.wait.clear(); card.missing.clear(); card.stages = 0; card.bad = false; news.mockClear(); stop = onLibraryLoaded(news); });
  afterEach(() => { stop(); for (const all of made.splice(0)) all.dispose(); card.bad = false; expect(card.held).toEqual([]); expect(card.stages).toBe(0); expect(vi.getTimerCount()).toBe(0); vi.useRealTimers(); });

  it("is given up when its file hangs, the page hears of it, and what comes later is given back", async () => {
    const all = heads();
    await vi.advanceTimersByTimeAsync(14_000); expect(all.ready).toBe(false); expect(news).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000); expect(all.ready).toBe(true); expect(all.failed("almagro/mara")).toBe(true); expect(news).toHaveBeenCalledTimes(1);
    await arrive("woman-a-middle"); expect(card.held).toEqual([]); expect(all.failed("almagro/mara")).toBe(true); expect(news).toHaveBeenCalledTimes(1);
  });

  it("is given up when its program hangs", async () => {
    const late: (() => void)[] = [], all = heads(() => new Promise((done) => { late.push(done); }));
    await arrive("woman-a-middle"); expect(all.ready).toBe(false);
    await vi.advanceTimersByTimeAsync(15_000); expect(all.ready).toBe(true); expect(all.failed("almagro/mara")).toBe(true);
    late[0]!(); await vi.advanceTimersByTimeAsync(0); expect(card.held).toEqual([]);
  });

  it("is given up when its program throws, and leaves nothing on the card", async () => {
    const all = heads(() => { throw new Error("no compiler"); });
    await arrive("woman-a-middle"); await vi.waitFor(() => expect(all.failed("almagro/mara")).toBe(true));
    expect(all.ready).toBe(true); expect(card.held).toEqual([]); expect(news).toHaveBeenCalledTimes(1);
  });

  it("is given up when its first pictures throw, without cutting the frame off", async () => {
    const all = heads(); card.bad = true;
    await arrive("woman-a-middle"); await vi.waitFor(() => expect(news).toHaveBeenCalledTimes(1));
    expect(all.warmStep()).toBe(true); expect(news).toHaveBeenCalledTimes(2); expect(targets).toEqual([frame]); expect(card.held).toEqual([]);
    expect([all.ready, all.failed("almagro/mara"), all.warmStep()]).toEqual([true, true, false]);
  });

  it("leaves the middle head in its place when the first pictures of the near one throw", async () => {
    const all = heads(), w = wearer(), draw = (): number => { const list: Object3D[] = []; all.emit(list, [w], room(1), performance.now() / 1000, false); return list.length / 2; };
    await arrive("woman-a-middle"); await vi.waitFor(() => expect(all.warmStep()).toBe(true));
    expect(draw()).toBe(1); card.bad = true; news.mockClear();
    await arrive("woman-a-near"); await vi.waitFor(() => expect(news).toHaveBeenCalledTimes(1));
    expect(all.warming).toBe(true);
    for (let i = 0; i < 60; i++) { expect(draw()).toBe(1); expect(w.gone.value).toBe(1); if (all.warming) all.warmStep(); await vi.advanceTimersByTimeAsync(16); }
    expect(all.warming).toBe(false);
    expect(card.held).toEqual(["woman-a-middle"]); expect(all.failed("almagro/mara")).toBe(false);
  });
});
