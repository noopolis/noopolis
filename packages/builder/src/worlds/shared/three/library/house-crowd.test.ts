// The full house: how many are drawn with which body, that nobody is lost or doubled, and that people rise in steps.
import { CompressedTexture, type Camera, type InstancedBufferGeometry, type Mesh, type Object3D, type WebGLRenderer } from "three";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { loadPeopleFile } from "./files-node.ts";
import { ACTS, framesOf, type House, type HouseFrame } from "./house-frame.ts";
import { FAR_CORNERS, withFar } from "./far-body.ts";
import { CLOSE_PX, FAR_PX, houseCrowd, MOST_CLOSE, MOST_NEXT } from "./house-crowd.ts";
import { crowdFragment, crowdVertex, shadowVertex } from "./shader.ts";
import { holding, type Choice } from "./frame.ts";
import { readNear, readPeople, type PeopleData } from "./pack.ts";
import { halved } from "./textures.ts";

let data: PeopleData;
const bodies = { toga: 12, palla: 5, dress: 5, belted: 4, work: 3, elder: 4 };
beforeAll(async () => { data = withFar(await readPeople((await loadPeopleFile("romans"))!)); });
afterEach(() => { vi.restoreAllMocks(); });
afterAll(() => { vi.unstubAllGlobals(); });

describe("the file of the Romans", () => {
  it("has several heads for each body, and all motions of a seat for everybody", () => {
    for (const [body, count] of Object.entries(bodies)) expect(data.persons.filter(({ id }) => id.startsWith(`roman-${body}-`)), body).toHaveLength(count);
    for (const { id, clips, levels } of data.persons) {
      for (const clip of [...ACTS, "stand", "walk"]) expect(clips[clip], `${id} ${clip}`).toBeDefined();
      expect(clips["walk"]![3], id).toBeGreaterThan(.5); expect(clips["walk"]![3], id).toBeLessThan(1.7);
      expect(levels[2][1]).toBeLessThanOrEqual(156 * 3); expect(levels[3][1]).toBeLessThanOrEqual(48 * 3);
    }
  });
  it("keeps a head on everybody, however small", () => {
    // Heights of the corners, as the file packs them: the second number of a corner's first word.
    const height = (corner: number): number => (data.shape[corner * 8]! >>> 16) / 65535 * data.span[1]! + data.span[0]!;
    for (const { id, levels } of data.persons) for (const [first, count] of levels) {
      const all = Array.from({ length: count / 3 }, (_, t) => [0, 1, 2].map((k) => height(first + t * 3 + k))), top = Math.max(...all.flat());
      expect(all.filter((t) => Math.min(...t) > top * .8).length, id).toBeGreaterThanOrEqual(10);
    }
  });
  it("has a near body for each that stays inside its numbers", async () => {
    const body = await readNear((await loadPeopleFile("roman-toga-1"))!);
    expect(Math.max(...body.index)).toBe(body.uv.length / 2 - 1); expect(body.solid).toBeGreaterThan(9000);
  });
});

describe("a full house", () => {
  const N = 12_000, choice = (i: number): Choice => ({ person: data.persons[i % data.persons.length]!, carry: "none", size: 1, offset: i % 40, inks: [1, 1, 1, 1] });
  // Straight ahead of the eye, one row behind the other.
  const houseOf = (first: number): House => {
    const at = new Float32Array(N * 3), ahead = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) { at[i * 3] = (i % 60 - 30) * .6; at[i * 3 + 2] = -first - Math.floor(i / 60) * .7; ahead[i * 2] = 1; }
    return { at, ahead, unit: 1, who: Array.from({ length: N }, (_, i) => choice(i)), blocks: Array.from({ length: N / 60 }, (_, k) => ({ first: k * 60, count: 60 })) };
  };
  const view = { right: [1, 0, 0], down: [0, -1, 0], front: [0, 0, 1], scale: 1, ox: 0, oy: 0, w: 4000, h: 2000, perspective: { eye: [0, 1, 0], focal: 700, near: .1, far: 900 } } as never;
  const drawn = async (house: House, canvas: EventTarget, does: HouseFrame["does"] = () => 0, small = false) => {
    vi.stubGlobal("createImageBitmap", async (_: unknown, as: { resizeWidth?: number; resizeHeight?: number }) => ({ width: as.resizeWidth ?? 8, height: as.resizeHeight ?? 4, close() {} }));
    let held = false, now = 1000;
    const again = { count: 0 };
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const reader = { small, dispose() {}, open: async () => new CompressedTexture([{ data: new Uint8Array(16), width: 4, height: 4 }, { data: new Uint8Array(16), width: 2, height: 2 }], 4, 4) };
    const Crowd = houseCrowd((is) => { held = is; }, reader), crowd = new Crowd(data, {}, { compileAsync: () => Promise.resolve(), domElement: canvas } as unknown as WebGLRenderer, {} as Camera);
    const there = new Uint8Array(N).fill(1), seen = house.blocks.map((_, i) => i);
    const frame = (more: Partial<HouseFrame> = {}): Object3D[] => { const walkers: HouseFrame["walkers"] = [], list: Object3D[] = []; framesOf.set(walkers, { house, seen, there, does, walkers, again: () => { again.count++; }, ...more }); crowd.emit(walkers, view, now / 1000, list, null); return list; };
    frame();
    for (let i = 0; i < 50 && !held; i++) { await new Promise((ok) => setTimeout(ok, 2)); frame(); }
    expect(held).toBe(true);
    return { crowd, frame, there, again, wait: (ms: number) => { now += ms; } };
  };
  it("draws everybody once: a fixed number as single figures, all others in four draws", async () => {
    const canvas = new EventTarget(), house = houseOf(5), { crowd, frame, there } = await drawn(house, canvas), list = frame();
    const of = crowd as unknown as { crowd: { sizes: { count: number }[]; near: { bodies: Map<string, unknown> } }; rows: { count: number }[] }, single = of.crowd.sizes.reduce((n, s) => n + s.count, 0), rest = of.rows.reduce((n, r) => n + r.count, 0);
    expect(single).toBeLessThanOrEqual(MOST_CLOSE); expect(single).toBeGreaterThan(MOST_CLOSE * .7);
    const full = (of.crowd.sizes[0] as unknown as { geometry: { attributes: Record<string, { array: Float32Array }> } }).geometry.attributes["personPart"]!.array[0]!;
    expect(data.persons.map((p) => p.seats![0]![0]), "the largest size sits too").toContain(full);
    expect(of.rows[0]!.count, "the light body").toBeLessThanOrEqual(MOST_NEXT); expect(of.rows[0]!.count).toBeGreaterThan(MOST_NEXT * .7);
    const inPicture = Array.from({ length: N }, (_, i) => i).filter((i) => Math.abs(house.at[i * 3]!) * 700 / -house.at[i * 3 + 2]! < 2000).length;
    expect(single + rest).toBeGreaterThan(inPicture - 60); expect(single + rest).toBeLessThanOrEqual(N);
    expect(list.length).toBeLessThanOrEqual(12);
    expect((crowd as unknown as { crowd: { textures: { picture: { value: CompressedTexture } } } }).crowd.textures.picture.value.mipmaps.map((m) => m.width), "the shared picture without its finest step").toEqual([2]);
    const lit = list.map((o) => ((o as unknown as { material: { uniforms: Record<string, { value: unknown }>; vertexShader: string } }).material)).filter(({ uniforms }) => uniforms["picture"]);
    expect(lit.length).toBeGreaterThan(3); for (const { uniforms } of lit) expect(uniforms["fewLamps"]?.value, "nobody glows in a dark street").toBe(1);
    expect(crowdFragment(true)).toContain("-.28*fewLamps");
    // Nothing throws light into the shade of a seat, as the walls of a street do: cloth there is not as light as in the sun.
    for (const { uniforms } of lit) expect(uniforms["deepShade"]?.value, "the shade of a house").toBe(1);
    const shade = crowdFragment(true); for (const light of ["sunAmbient*fill", ".30*fill*", ".3-.18*deepShade"]) expect(shade).toContain(light);
    // Linen does not shine: a fold in the picture of the cloth gets little more sun than the body under it, and skin keeps its own.
    expect(shade).toContain("N=folded(N,skyWorld,vUv); N=dull(N,flatN,deepShade*(1.-skin));"); expect(shade).toContain("max(body+.08+.5*max(body,0.),0.)"); expect(crowdFragment(false)).not.toContain("dull(");
    // At night they keep the tone of their paint and the knee of the lamps, as the street of an old city does.
    for (const word of ["c=oldNight(c,ink,nightGlow)", "c=oldLampKnee(c,nightGlow)"]) expect(crowdFragment(true)).toContain(word);
    there.fill(0); expect(frame()).toHaveLength(0);
    expect(holding.get(canvas), "the card holds the Romans, not the people of a modern city").toBe(data);
    crowd.dispose();
  });
  it("keeps to the limits a building sets", async () => {
    const { crowd, frame } = await drawn({ ...houseOf(5), most: [160, 700] }, new EventTarget()), of = crowd as unknown as { crowd: { sizes: { count: number }[] }; rows: { count: number }[] };
    frame();
    expect(of.crowd.sizes.reduce((n, s) => n + s.count, 0)).toBeLessThanOrEqual(160); expect(of.rows[0]!.count).toBeLessThanOrEqual(700); expect(of.rows[0]!.count).toBeGreaterThan(400);
    crowd.dispose();
  });
  it("gives eleven bodies and twenty people right at the eye their own file, and many behind them the full far body", { timeout: 60_000 }, async () => {
    const { crowd, frame, wait, again } = await drawn(houseOf(2), new EventTarget()), near = (crowd as unknown as { crowd: { near: { bodies: Map<string, { rows: { count: number; geometry: { attributes: Record<string, { array: Float32Array }> } } } | null> } } }).crowd.near;
    for (let i = 0; i < 4000 && near.bodies.size < 11; i++) { wait(5); frame(); await new Promise((ok) => setTimeout(ok, 5)); }
    for (let i = 0; i < 40; i++) { frame(); await new Promise((ok) => setTimeout(ok, 5)); }
    expect(near.bodies.size).toBe(11); expect([...near.bodies.values()].reduce((all, b) => all + b!.rows.count, 0)).toBe(20);
    for (const [id, b] of near.bodies) for (let i = 0; i < b!.rows.count; i++) expect(b!.rows.geometry.attributes["personPart"]!.array[i * 3], `${id} knows that they sit`).toBe(1);
    const full = (crowd as unknown as { crowd: { sizes: { count: number }[] } }).crowd.sizes[0]!.count;
    expect(full, "hands with fingers beyond the nearest rows").toBeGreaterThan(48); expect(full).toBeLessThanOrEqual(140);
    for (const b of near.bodies.values()) expect((b as unknown as { pictures: { folds: { value: { image: { width: number } } } } }).pictures.folds.value.image.width, "folds of half the size").toBeLessThanOrEqual(704);
    // With a clock that stands still nothing else draws the picture in which a loaded body shows.
    expect(again.count, "asked for more pictures while files came in").toBeGreaterThan(0);
    await new Promise((ok) => setTimeout(ok, 100)); const asked = again.count;
    frame(); await new Promise((ok) => setTimeout(ok, 100)); expect(again.count, "and for none once all are in").toBe(asked);
    crowd.dispose();
  });
  it("gives no file to who sits beside the eye, out of the picture", { timeout: 60_000 }, async () => {
    const house = houseOf(2);
    for (let i = 0; i < 40; i++) { house.at[i * 3] = i % 2 ? 2.3 : -2.3; house.at[i * 3 + 2] = -.5; }
    const { crowd, frame, wait } = await drawn(house, new EventTarget()), near = (crowd as unknown as { crowd: { near: { bodies: Map<string, { rows: { count: number; geometry: { attributes: Record<string, { array: Float32Array }> } } } | null> } } }).crowd.near;
    for (let i = 0; i < 4000 && near.bodies.size < 11; i++) { wait(5); frame(); await new Promise((ok) => setTimeout(ok, 5)); }
    for (let i = 0; i < 40; i++) { frame(); await new Promise((ok) => setTimeout(ok, 5)); }
    let count = 0;
    for (const b of near.bodies.values()) for (let i = 0; i < b!.rows.count; i++) { count++; expect(b!.rows.geometry.attributes["personAt"]!.array[i * 4 + 2]! < -1).toBe(true); }
    expect(count).toBe(20);
    crowd.dispose();
  });
  it("gives a phone half as many files, with pictures of half the size", { timeout: 60_000 }, async () => {
    const { crowd, frame, wait } = await drawn(houseOf(2), new EventTarget(), undefined, true), near = (crowd as unknown as { crowd: { near: { bodies: Map<string, { rows: { count: number }; pictures: { folds: { value: { image: { width: number } } } } } | null> } } }).crowd.near;
    for (let i = 0; i < 4000 && near.bodies.size < 6; i++) { wait(5); frame(); await new Promise((ok) => setTimeout(ok, 5)); }
    for (let i = 0; i < 40; i++) { frame(); await new Promise((ok) => setTimeout(ok, 5)); }
    expect(near.bodies.size).toBe(6); expect([...near.bodies.values()].reduce((all, b) => all + b!.rows.count, 0)).toBe(12);
    for (const b of near.bodies.values()) expect(b!.pictures.folds.value.image.width).toBe(4);
    const sizes = [[16, 8], [8, 4], [4, 4]].map(([width, height]) => ({ data: new Uint8Array(width! * height!), width: width!, height: height! })), picture = halved(new CompressedTexture(sizes, 16, 8));
    expect(picture.image).toEqual({ width: 8, height: 4 }); expect(picture.mipmaps.map(({ width }) => width)).toEqual([8, 4]);
    crowd.dispose();
  });
  it("gives the distant only the small bodies, and lets them stand up in steps", async () => {
    let up = 0;
    const house = houseOf(130), { crowd, frame, wait } = await drawn(house, new EventTarget(), () => up), of = crowd as unknown as { rows: { count: number; geometry: { attributes: Record<string, { array: Float32Array }> } }[]; crowd: { sizes: { count: number }[] } };
    frame();
    expect(1.75 * 700 / 130).toBeLessThan(CLOSE_PX); expect(of.crowd.sizes.reduce((n, s) => n + s.count, 0)).toBe(0);
    const row = of.rows.find(({ count }) => count)!, clips = data.persons[0]!.clips, one = (): number => row.geometry.attributes["personNow"]!.array[0]!, inside = (clip: string): boolean => one() >= clips[clip]![0] && one() < clips[clip]![0] + clips[clip]![1];
    const level = of.rows.indexOf(row) + 1, wears = (): number => row.geometry.attributes["personPart"]!.array[0]!;
    expect(inside("sit")).toBe(true); expect(data.persons.map((p) => p.seats![level]![0]), "clothes of the seat").toContain(wears());
    up = 4; wait(300); frame(); expect(inside("rise")).toBe(true); const first = one();
    wait(300); frame(); expect(inside("rise")).toBe(true); expect(one()).toBeGreaterThan(first);
    for (let i = 0; i < 4; i++) { wait(300); frame(); }
    expect(inside("up")).toBe(true); expect(data.persons.map((p) => p.levels[level]![0]), "clothes of who stands").toContain(wears());
    up = 0; wait(300); frame(); expect(inside("rise")).toBe(true);
    crowd.dispose();
  });
  it("lets the distant part their hands on the way to a clap and back, too", async () => {
    let does = 0;
    const { crowd, frame, wait } = await drawn(houseOf(130), new EventTarget(), () => does), of = crowd as unknown as { rows: { count: number; geometry: { attributes: Record<string, { array: Float32Array }> } }[] };
    frame();
    const row = of.rows.find(({ count }) => count)!, { sit, clap, part } = data.persons[0]!.clips, first = part![0], read = (): number[] => [...row.geometry.attributes["personNow"]!.array.slice(0, 4), ...row.geometry.attributes["personThen"]!.array.slice(0, 2)];
    const within = (frame: number, clip: typeof sit): boolean => frame >= clip![0] && frame < clip![0] + clip![1];
    // A twelfth of the way is half of one of the six pieces: from the lap to the first pose.
    does = 2; frame(); expect(within(read()[4]!, sit)).toBe(true); expect(read()[3]).toBe(1);
    wait(350 / 12); frame(); expect(read()[0]).toBe(first); expect(within(read()[4]!, sit)).toBe(true); expect(read()[3]).toBeGreaterThan(.4);
    wait(350 / 6); frame(); expect([read()[0], read()[4]]).toEqual([first + 1, first]); expect(read()[3]).toBeCloseTo(.5);
    wait(400); frame(); expect(within(read()[0]!, clap)).toBe(true); expect(read()[3]).toBe(0);
    does = 0; frame(); wait(350 / 4); frame(); expect([read()[0], read()[4]]).toEqual([first + 3, first + 4]);
    // Leaning forward joins at the second of them, in the time of two pieces.
    wait(400); frame(); does = 1; frame(); wait(500); frame(); does = 2; frame(); wait(350 / 6); frame(); expect(read()[0]).toBe(first + 1); expect(within(read()[4]!, data.persons[0]!.clips["lean"]!)).toBe(true); expect(read()[3]).toBeCloseTo(1 - .5 ** 1.3);
    wait(350 / 4); frame(); expect([read()[0], read()[4]]).toEqual([first + 2, first + 1]); expect(read()[3]).toBeCloseTo(.5);
    wait(400); frame(); does = 1; frame(); wait(350 * .9); frame(); expect(read()[4]).toBe(first + 1); expect(within(read()[0]!, data.persons[0]!.clips["lean"]!)).toBe(true);
    // To raise the arms from the lap is a change as before.
    wait(400); frame(); does = 0; frame(); wait(400); frame(); does = 3; frame(); wait(100); frame(); expect(within(read()[4]!, sit)).toBe(true); expect(read()[0]).toBeLessThan(first);
    crowd.dispose();
  });
  it("tells every size how much too low a step is, and nobody who stands", async () => {
    let up = 0;
    const far = houseOf(130), near = houseOf(5);
    for (const [house, single] of [[near, true], [far, false]] as const) {
      up = 0;
      const { crowd, frame, wait } = await drawn({ ...house, sink: new Float32Array(N).fill(.15) }, new EventTarget(), () => up), of = crowd as unknown as { rows: { count: number; geometry: { attributes: Record<string, { array: Float32Array }> } }[]; crowd: { sizes: { count: number; geometry: { attributes: Record<string, { array: Float32Array }> } }[] } };
      frame();
      const row = (single ? of.crowd.sizes : of.rows).find(({ count }) => count)!, number = (name: string, at: number): number => row.geometry.attributes[name]!.array[at]!;
      expect(number("personPart", 2)).toBeCloseTo(.15); expect(number("personAt", 1), "the hips stay on the stone").toBeCloseTo(-.15);
      up = 4; wait(900); frame(); wait(900); frame();
      expect(number("personPart", 2)).toBe(0); expect(number("personAt", 1)).toBe(0);
      crowd.dispose();
    }
    for (const shader of [crowdVertex(true), crowdVertex(false, true), shadowVertex(true), shadowVertex(false, true)]) expect(shader).toContain("stretched(P);");
  });
  it("gives who is less than three pixels tall a dozen triangles, by size alone and also with raised arms", async () => {
    // Everybody at one distance, a little taller or shorter, as people are.
    const size = (i: number): number => .955 + .08 * (i % 10) / 9, away = (px: number): number => 1.75 * 700 / px, flat = houseOf(away(FAR_PX)), at = flat.at.map((v, k) => k % 3 === 2 ? 0 : v), house = { ...flat, at, who: flat.who.map((c, i) => ({ ...c, size: size(i) })) };
    const place = (px: number): void => { for (let i = 0; i < N; i++) at[i * 3 + 2] = -away(px); };
    let act = 0;
    place(2.4);
    const { crowd, frame, there } = await drawn(house, new EventTarget(), () => act), rows = (crowd as unknown as { rows: { count: number; mesh: Mesh; geometry: InstancedBufferGeometry }[] }).rows, counts = (): number[] => rows.map(({ count }) => count);
    const sent = (list: Object3D[]): number => list.reduce((all, o) => { const g = (o as Mesh).geometry as InstancedBufferGeometry; return all + Math.min(g.drawRange.count, g.index?.count ?? Infinity) * g.instanceCount; }, 0);
    expect(sent(frame()), "entries of a full house from far").toBe(N * FAR_CORNERS); expect(counts()).toEqual([0, 0, 0, N]);
    const part = (): number => rows[3]!.geometry.attributes["personPart"]!.array[0]!;
    expect(part()).toBe(data.persons[0]!.far![1][0]);
    act = 3; frame(); expect(counts(), "arms up").toEqual([0, 0, 0, N]); const now = rows[3]!.geometry.attributes["personNow"]!.array[0]!, [first, long] = data.persons[0]!.clips["raise"]!;
    expect(now >= first && now < first + long, "the motion of raised arms").toBe(true);
    // On the way nearer they change one after the other, and nobody is lost or drawn twice.
    const shares = [2.8, 2.9, 3, 3.1, 3.2].map((px) => { place(px); frame(); expect(counts().reduce((a, b) => a + b)).toBe(N); return rows[2]!.count / N; });
    expect(shares[0]).toBe(0); expect(shares.at(-1)).toBe(1); expect(shares).toEqual([...shares].sort((a, b) => a - b));
    expect(Math.max(...shares.slice(1).map((v, i) => v - shares[i]!)), "never most of a stand at once").toBeLessThan(.5);
    // And a small step back changes nobody again.
    const held = rows[2]!.count; place(3.1); frame(); expect(rows[2]!.count).toBe(held);
    // Neither their order nor their place decides: half of the house gives the same bodies to who is left.
    place(3); frame(); there.fill(0, 0, N / 2); frame(); const half = counts(); there.fill(1); expect(half[2]! + half[3]!).toBe(N / 2);
    crowd.dispose();
  });
});
