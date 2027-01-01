import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { CompressedTexture, type Camera, type WebGLRenderer } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { personOf } from "../look-person-traits.ts";
import type { BodyTraffic, RobotBody } from "../body-parts.ts";
import { APART, Cast } from "./cast.ts";
import { choose, MOST_SKIN, packInk } from "./choice.ts";
import { BUFFER, grown, FULL_PX, LibraryCrowd, LIGHT_PX, MOST_ALL, MOST_BYTES, MOST_FULL, MOST_LIGHT, NEAR_PX, tallOn } from "./crowd.ts";
import { clipOf, Motions, showClip } from "./figure.ts";
import { holding, onLibraryLoaded, type Figure } from "./frame.ts";
import { loadPeopleFile } from "./files-node.ts";
import { HELD, KEPT, MOST_NEAR } from "./near.ts";
import { BONES, readNear, readPeople, type PeopleData } from "./pack.ts";
import { crowdFragment } from "./shader.ts";
import { splitFigures } from "./split.ts";
import type { PeopleTextures } from "./textures.ts";

let data: PeopleData, romans: PeopleData;
beforeAll(async () => { data = await readPeople((await loadPeopleFile("people"))!); romans = await readPeople((await loadPeopleFile("romans"))!); });
const ids = Array.from({ length: 3000 }, (_, i) => `crowd.${i}`);
const figure = (more: Partial<Figure> = {}): Figure => ({ id: "crowd.1", x: 0, y: 0, z: 0, ahead: 1, across: 0, unit: .42, act: "stand", stride: 0, room: 0, ...more });

describe("direct sun on skin and hair", () => {
  it.each([true, false])("keeps the original pigment through the light pass, near %s", (near) => {
    const source = crowdFragment(near);
    expect(source).toContain("cityLight(toScreen(c),N,vRoom,skin,vHair.g>0.?w.x:0.)");
    // Open shade has the floor from the soft shadow lookup, even in a fully occluded street.
    expect(source).toContain("smoothstep(sunShadowSoft,1.,reach)*sunGrade.x*(1.-night)");
    expect(source).toContain("vec3 diffuse=ink*(sunAmbient*");
    // Occlusion removes the direct beam but keeps the same sky illumination and source pigment.
    expect(source).toContain("vec3 shade=diffuse-ink*sunColor*");
    expect(source).toContain("c=mix(c,shade,mask*sunGrade.x*(1.-night))");
    expect(source.indexOf("c=mix(c,shade,")).toBeLessThan(source.indexOf("c=mix(c,diffuse+shine,"));
    expect(source).toContain("c=mix(c,diffuse+shine,mask*sun)");
    expect(source.indexOf("diffuse+shine")).toBeGreaterThan(source.indexOf("c=mix(personLight"));
    expect(source.indexOf("diffuse+shine")).toBeLessThan(source.indexOf("c+=ink*(lampLight"));
  });
});

it("smooths cloth chroma on ETC1S packs and passes full colour through on UASTC packs", async () => {
  const shader = crowdFragment(true);
  expect(shader).toContain("uniform float clothSmooth;");
  expect(shader).toContain("float m=mask*clothSmooth;");
  expect(shader).toContain("if(m<=.01) return fine;");
  expect(shader).toContain("textureLod(picture,vUv,3.)");
  expect(shader).toContain("dot(fine-soft,luma)");
  expect(shader.indexOf("clothColour(s.rgb")).toBeGreaterThan(0);
  expect(shader.indexOf("clothColour(s.rgb")).toBeLessThan(shader.indexOf("c*=mix(vec3(1.),vInk"));
  const modern = await readNear((await loadPeopleFile("delegate-1"))!);
  const legacy = await readNear((await loadPeopleFile("roman-belted-1"))!);
  expect(modern.clean).toBe(true);
  expect(legacy.clean).toBe(false);
});

it("shades both eye surfaces separately from the skin and lashes on every near body", async () => {
  for (const { id } of data.persons) {
    const { places, index, solid, span } = await readNear((await loadPeopleFile(id))!);
    const count = [0, 0];
    for (let i = 0; i < places.length; i += 4) if (places[i + 3]) count[places[i]! * span[1] / 65535 + span[0] < 0 ? 0 : 1]!++;
    expect(count, id).toEqual([73, 73]);
    for (let i = 0; i < solid; i += 3) {
      const flags = [0, 1, 2].map(j => places[index[i + j]! * 4 + 3]);
      if (flags.some(Boolean) && !flags.every(Boolean)) throw new Error(id + " has an eye colour on the eyelid");
    }
  }
  expect(crowdFragment(true)).toContain("vKind==4");
});

describe("the people files", () => {
  const folder = join(import.meta.dirname, "files");
  it("hold everybody, small for the street, one file for each near body, the joints and the arms of the crews", () => {
    const show = ["roman-arms-1.bin", "roman-arms-2.bin", "roman-arms-3.bin", "roman-joints.bin"];
    expect(statSync(join(folder, "people.bin")).size).toBeLessThan(5_800_000);
    const near = readdirSync(folder).filter((f) => f !== "people.bin" && f !== "romans.bin");
    expect(near.sort()).toEqual([...[...data.persons, ...romans.persons].map((p) => p.id + ".bin"), ...show].sort());
    expect(statSync(join(folder, "romans.bin")).size).toBeLessThan(5_500_000);
    for (const file of near) expect(statSync(join(folder, file)).size, file).toBeLessThan(800_000);
    for (const file of show) expect(statSync(join(folder, file)).size, file).toBeLessThan(150_000);
  });
  it("stay inside their textures, every body with every motion", () => {
    const frames = data.motion.length / 8 / BONES, corners = data.shape.length / 8;
    for (const p of data.persons) {
      for (const [first, count] of p.levels) expect(first + count).toBeLessThanOrEqual(corners);
      expect(p.levels[3][1]).toBeLessThan(p.levels[2][1]);
      expect(p.levels[2][1]).toBeLessThan(p.levels[1][1]);
      expect(p.levels[1][1]).toBeLessThan(p.levels[0][1]);
      for (const clip of ["walk", "stand", "stand2", "phone", "talk", "listen", "sit"]) expect(p.clips[clip], p.id + " " + clip).toBeDefined();
      for (const [first, count, step] of Object.values(p.clips)) { expect(first + count).toBeLessThanOrEqual(frames); expect(step).toBeGreaterThan(0); }
    }
  });
  it("give a near body its corners back", async () => {
    for (const id of ["argyle", "berlin-f04"]) {
      const body = await readNear((await loadPeopleFile(id))!), corners = body.uv.length / 2, tall = Math.max(...body.places.filter((_, i) => i % 4 === 1));
      expect(Math.max(...body.index)).toBe(corners - 1);
      expect(body.solid).toBeGreaterThan(9000);
      expect(tall / 65535 * body.span[1] + body.span[0]).toBeGreaterThan(1.5);
      for (let i = 0; i < corners; i += 97) expect(body.weights.slice(i * 4, i * 4 + 4).reduce((a, b) => a + b, 0)).toBe(255);
      expect(!!body.tone).toBe(id === "berlin-f04");
    }
  });
});

it("the folds of a near body are laid by the size of its picture, 1408 by 896 for everybody of a modern city", async () => {
  for (const { id } of data.persons) {
    const { picture } = await readNear((await loadPeopleFile(id))!), v = new DataView(picture.buffer, picture.byteOffset);
    expect([v.getUint32(20, true), v.getUint32(24, true)], id).toEqual([1408, 896]);
  }
});

describe("who somebody is", () => {
  it("never changes, and keeps the sex, the age and the head cover the simulation gives", () => {
    const used = new Map<string, number>();
    for (const id of ids) {
      const c = choose(id, data.persons), p = personOf(id, false);
      expect(choose(id, data.persons)).toEqual(c);
      expect(c.person.sex).toBe(p.presents === "woman" ? "f" : "m");
      if (c.person.sex === "m") expect(c.person.kind.includes("o")).toBe(p.age === "elder");
      expect(c.person.id === "scarf-olive").toBe(p.hair === "headscarf");
      used.set(c.person.id, (used.get(c.person.id) ?? 0) + 1);
    }
    expect(used.size).toBeGreaterThan(30);
    expect(Math.max(...used.values()) / ids.length).toBeLessThan(.16);
  });
  it("gives dark-skinned adults black to dark brown hair, and leaves everybody else theirs", () => {
    const light = (packed: number): number => [.2126, .7152, .0722].reduce((all, k, i) => all + k * ((packed >> 16 - 8 * i & 255) / 255) ** 2.2, 0);
    const fair: number[] = [];
    let seen = 0;
    for (const id of ids) {
      const p = personOf(id, false), c = choose(id, data.persons), hair = c.person.hair.reduce((all, v, i) => all + [.2126, .7152, .0722][i]! * v * 4 * ((c.inks[1] >> 8 * i & 255) / 255) ** 2, 0);
      if (p.age === "elder" || c.inks[1] === packInk([1, 1, 1])) continue;
      if (light(p.palette[0]!) < .19) { seen++; expect(hair, id + " " + c.person.id).toBeLessThan(.06); }
      else if (light(p.palette[1]!) > .5) fair.push(hair);
    }
    expect(seen).toBeGreaterThan(300);
    expect(fair.reduce((all, v) => all + v, 0) / fair.length).toBeGreaterThan(.2);
  });
  it("keeps the light ginger hair brown in daylight", () => {
    const id = "cycle.12355.13", c = choose(id, data.persons);
    expect(personOf(id, false).palette[1]).toBe(0xb4572a);
    const [r, g, b] = c.person.hair.map((v, i) => v * 4 * ((c.inks[1] >> 8 * i & 255) / 255) ** 2) as [number, number, number];
    expect(r).toBeLessThan(.10);
    expect(r).toBeGreaterThan(g * 2);
    expect(b).toBeLessThan(g * .5);
  });
  it("gives the old grey or white hair, not brown", () => {
    const old = ids.filter((id) => personOf(id, false).age === "elder").map((id) => choose(id, data.persons)).filter((c) => c.inks[1] !== packInk([1, 1, 1]));
    const hair = old.map((c) => c.person.hair.map((v, i) => v * 4 * ((c.inks[1] >> 8 * i & 255) / 255) ** 2) as [number, number, number]);
    expect(old.length).toBeGreaterThan(100);
    for (const [r, g, b] of hair) expect(Math.max(r, g) - b, `${r} ${g} ${b}`).toBeLessThan(.25 * r);
    expect(hair.filter(([, g]) => g > .15).length / old.length).toBeGreaterThan(.9);
  });
  it("gives hair one hue, that of its picture, and leaves a hat its own colours", () => {
    for (const id of ids) {
      const { person, inks } = choose(id, data.persons), hue = [inks[0], inks[2], inks[3]].map((ink) => 4 * ((ink >>> 24) / 255) ** 2), light = [.2126, .7152, .0722];
      if (inks[1] === packInk([1, 1, 1])) { expect(hue, id).toEqual([0, 0, 0]); continue; }
      const made = person.hair.reduce((all, v, i) => all + v * light[i]!, 0);
      hue.forEach((v, i) => { expect(Math.abs(v - Math.min(4, person.hair[i]! / made)), id).toBeLessThan(.03); });
    }
  });
  it("changes a skin no more than its picture bears", () => {
    for (const id of ids) for (let i = 0, ink = choose(id, data.persons).inks[0]; i < 3; i++, ink >>= 8) {
      const by = 4 * ((ink & 255) / 255) ** 2;
      expect(by).toBeGreaterThan(.98 / MOST_SKIN); expect(by).toBeLessThan(1.02 * MOST_SKIN);
    }
  });
  it("puts nobody beside their double, and lets everybody stay who they are", () => {
    const queue = Array.from({ length: 24 }, (_, i) => figure({ id: `queue.${i}`, x: i * .3 })), cast = new Cast(data.persons), plain = new Cast(data.persons);
    const doubles = (of: Cast): number => queue.filter((f, i) => queue.some((o, j) => j < i && Math.abs(o.x - f.x) / f.unit < APART && of.who(o).person === of.who(f).person)).length;
    cast.settle(queue);
    expect(doubles(plain)).toBeGreaterThan(2);
    expect(doubles(cast)).toBe(0);
    for (const f of queue) expect(cast.who(f).person.sex).toBe(plain.who(f).person.sex);
    const were = queue.map((f) => cast.who(f)), again = new Cast(data.persons);
    again.settle(queue.slice().reverse());
    expect(queue.map((f) => again.who(f))).toEqual(were);
    cast.settle(queue.map((f) => ({ ...f, x: 0 })));
    expect(queue.map((f) => cast.who(f))).toEqual(were);
  });
  it("never changes a named agent: the crowd beside them does", () => {
    const mira = figure({ id: "mira" }), cast = new Cast(data.persons), { person } = cast.who(mira);
    const doubles = ids.filter((id) => choose(id, data.persons).person === person).slice(0, 3).map((id, i) => figure({ id, x: .3 + i }));
    expect(doubles).toHaveLength(3);
    cast.settle([...doubles, mira]);
    expect(cast.who(mira).person).toBe(person);
    for (const f of doubles) expect(cast.who(f).person).not.toBe(person);
  });
  it("packs a colour finely toward dark", () => {
    expect(packInk([1, 1, 1])).toBe(0x808080);
    expect(packInk([9, 0, .01])).toBe(255 | 13 << 16);
  });
});

describe("the sizes", () => {
  const view = { right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale: 10, ox: 0, oy: 0, w: 1280, h: 720 } as never;
  it("grow from above without a step, and never at eye height or near", () => {
    let last = grown(.2, .7) * .2;
    for (let px = .2; px < 400; px *= 1.05) {
      const now = grown(px, .7) * px;
      expect(now).toBeGreaterThanOrEqual(last * .999);
      last = now;
      expect(grown(px, .05)).toBe(1);
    }
    expect(grown(1, .7)).toBeGreaterThan(5);
    for (const px of [LIGHT_PX, FULL_PX, NEAR_PX]) expect(grown(px, 1)).toBeLessThan(1.02);
    expect(tallOn(view, figure())).toBeCloseTo(1.75 * .42 * 10);
  });
});

describe("the motion", () => {
  it("follows the way walked and runs into a new one without a jump", () => {
    const c = choose("crowd.7", data.persons), walk = clipOf(c, "walk"), out = { a: 0, b: 0, mix: 0, hand: undefined, back: undefined };
    const cycle = walk[1] * walk[2] * walk[3];
    expect(cycle).toBeGreaterThan(.9);
    const at = showClip(walk, c, 5, .4, { ...out }), again = showClip(walk, c, 99, .4 + cycle, { ...out });
    expect([again.a, again.b]).toEqual([at.a, at.b]);
    expect(again.mix).toBeCloseTo(at.mix, 5);
    const m = new Motions(), stand = m.show(figure(), c, 1, 10);
    expect(stand.left).toBe(0);
    const from = stand.now.a, go = m.show(figure({ act: "walk", stride: 1 }), c, 1, 10.01);
    expect(go.left).toBe(1);
    expect(go.before.a).toBe(from);
    expect(m.show(figure({ act: "walk", stride: 1 }), c, 1, 10.5).left).toBe(0);
  });
});

describe("whom the library dresses", () => {
  const body = (more: Partial<RobotBody>): RobotBody => ({ id: "crowd.1", posture: "standing", look: { look: "person" }, ...more }) as RobotBody;
  const item = (b: RobotBody, more: Partial<BodyTraffic> = {}): BodyTraffic => ({ at: [3, .3, 4], turn: [0, 1], scale: 1, body: b, ...more }) as BodyTraffic;
  it("takes the crowd where it stands and leaves everybody else as they are", () => {
    const { rest, figures } = splitFigures([item(body({})), item(body({ id: "mira" })), item(body({ look: { look: "person", child: true } as never })), item(body({ look: { look: "robot" } as never })),
      item(body({ guide: true } as never)), item(body({ posture: "cycling" } as never)), item(body({}), { indoors: true } as never)], .42);
    expect(rest).toHaveLength(4);
    expect(figures).toHaveLength(3);
    expect(figures[0]).toMatchObject({ x: 3, y: .3, z: 4, ahead: 0, across: 1, act: "walk" });
  });
  it("takes riders out of their seats and leaves the driver", () => {
    const rider = (id: string, posture: string): unknown => ({ id, posture, look: { look: "person" }, at: [1, 1, 1], scale: 1, heading: 0 });
    const { rest, figures } = splitFigures([{ at: [0, 0, 0], turn: [1, 0], scale: 1, riders: [rider("line.1", "seated"), rider("line.2", "driving")] } as never], .42);
    expect(figures.map((f) => [f.id, f.act])).toEqual([["line.1", "sit"]]);
    expect(rest[0]!.riders).toHaveLength(1);
  });
});

describe("a city of any size", () => {
  // The folds are as large here as on the card, and so is a compressed picture: one byte a point, a third more for its
  // smaller copies.
  beforeAll(() => { vi.stubGlobal("createImageBitmap", async (blob: Blob) => {
    const v = new DataView(await blob.arrayBuffer());
    expect(v.getUint32(12)).toBe(0x56503820); // "VP8 "
    return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff };
  }); });
  const reader = { dispose() {}, async open(bytes: Uint8Array): Promise<CompressedTexture> {
    const v = new DataView(bytes.buffer, bytes.byteOffset), width = v.getUint32(20, true), height = v.getUint32(24, true);
    expect([width % 4, height % 4]).toEqual([0, 0]);
    return new CompressedTexture([{ data: new Uint8Array(Math.ceil(width * height * 4 / 3)), width, height }], width, height);
  } };
  const crowdOf = (domElement = new EventTarget()): LibraryCrowd => new LibraryCrowd(data, {}, { compileAsync: () => Promise.resolve(), domElement } as unknown as WebGLRenderer, {} as Camera, reader);
  afterAll(() => { vi.unstubAllGlobals(); });
  const eye = (focal: number): never => ({ right: [1, 0, 0], down: [0, -1, 0], front: [0, 0, 1], scale: 1, ox: 0, oy: 0, w: 1280, h: 720,
    perspective: { eye: [0, 0, 0], focal, near: .1, far: 900 } }) as never;
  const settled = async (crowd: LibraryCrowd, frame: () => unknown, done: () => boolean): Promise<void> => {
    for (let i = 0; i < 4000 && !done(); i++) { frame(); await new Promise((ok) => setTimeout(ok, 5)); }
    expect(done()).toBe(true);
  };

  it("draws a fixed number of each body and holds a fixed number of bytes", { timeout: 60_000 }, async () => {
    const crowd = crowdOf(), list: never[] = [];
    // Half a million people, the first of them at arm's length.
    const people = Array.from({ length: 500_000 }, (_, i) => figure({ id: "crowd." + i, x: i % 40 * .1, z: -1 - i * .004 }));
    const seen = (many: number): number[] => { crowd.emit(people.slice(0, many), eye(900), 1, list, null); return crowd.sizes.map((s) => s.count); };
    await settled(crowd, () => crowd.emit(people.slice(0, 60), eye(900), 1, list, null), () => crowd.near.bodies.size === HELD);
    for (let i = 0; i < 60; i++) { seen(400); await new Promise((ok) => setTimeout(ok, 5)); }
    expect(crowd.near.bodies.size).toBe(HELD);
    const [full = 0, light = 0, small = 0, least = 0] = seen(people.length), near = [...crowd.near.bodies.values()].reduce((all, b) => all + b!.rows.count, 0);
    expect(near).toBe(MOST_NEAR);
    expect(full).toBe(MOST_FULL);
    expect(full + light + near).toBe(MOST_LIGHT);
    expect(full + light + near + small + least).toBe(MOST_ALL);
    const bytes = crowd.bytes();
    expect(bytes).toBeLessThan(MOST_BYTES);
    expect(bytes).toBeGreaterThan(MOST_BYTES * .6);
    seen(100_000);
    expect(crowd.bytes()).toBe(bytes);
    crowd.dispose();
  });
  it("is worn on the canvas whose card holds it, and on no other", { timeout: 60_000 }, async () => {
    const one = new EventTarget(), two = new EventTarget(), a = crowdOf(one), b = crowdOf(two), draw = (crowd: LibraryCrowd): unknown => crowd.emit([], eye(900), 1, [], null);
    await settled(a, () => draw(a), () => holding.has(one));
    expect(holding.has(two)).toBe(false);
    await settled(b, () => draw(b), () => holding.has(two));
    a.dispose();
    expect([holding.has(one), holding.has(two)]).toEqual([false, true]);
    b.dispose();
  });
  it("lets nobody at the line between two bodies flip back and forth", () => {
    const crowd = crowdOf(), at = (px: number): number => { crowd.emit([figure({ z: -1.75 * .42 * 900 / px })], eye(900), 1, [], null); return crowd.sizes[0]!.count; };
    expect([FULL_PX * 1.05, FULL_PX * BUFFER * 1.01, FULL_PX * 1.05, FULL_PX * .99, FULL_PX * 1.05].map(at)).toEqual([0, 1, 1, 0, 0]);
    crowd.dispose();
  });
  it("gives a near body back when others come nearer", { timeout: 60_000 }, async () => {
    const crowd = crowdOf(), list: never[] = [];
    for (let turn = 0; turn < 3; turn++) {
      const people = Array.from({ length: 30 }, (_, i) => figure({ id: `crowd.${turn}.${i}`, x: i * .1, z: -1.5 }));
      const wanted = (): Set<string> => new Set(people.map((f) => crowd.who(f).person.id));
      await settled(crowd, () => crowd.emit(people, eye(900), 1, list, null), () => [...crowd.near.bodies.keys()].filter((id) => wanted().has(id)).length >= HELD);
      expect(crowd.near.bodies.size).toBe(HELD);
      expect(crowd.bytes()).toBeLessThan(MOST_BYTES);
    }
    // Nobody near any more: after a while the near bodies go.
    const now = performance.now(), clock = vi.spyOn(performance, "now").mockReturnValue(now + KEPT * 1000 + 1);
    crowd.emit([figure({ z: -300 })], eye(900), 1, list, null);
    clock.mockRestore();
    expect(crowd.near.bodies.size).toBe(0);
    crowd.dispose();
  });
  it("keeps requesting a frame through an empty promotion round, notifies on arrival, and settles on failure", async () => {
    const repaints: number[] = [];
    const stop = onLibraryLoaded(() => repaints.push(repaints.length));
    try {
      let resolveOpen!: () => void;
      const gate = new Promise<void>((r) => { resolveOpen = r; });
      const slowReader = { dispose() {}, open: async (bytes: Uint8Array) => { await gate; return reader.open(bytes); } };
      let resolveBuild!: () => void;
      const buildGate = new Promise<void>((r) => { resolveBuild = r; });
      const canvas = new EventTarget();
      const crowd = new LibraryCrowd(data, {}, { compileAsync: () => buildGate, domElement: canvas } as unknown as WebGLRenderer, {} as Camera, slowReader);
      expect(crowd.waiting()).toBe(true);
      expect(crowd.emit([], eye(900), 1, [], null)).toBe(true);
      expect(holding.has(canvas)).toBe(false);
      resolveOpen(); resolveBuild();
      await new Promise((r) => setTimeout(r, 20));
      expect(repaints.length).toBeGreaterThan(0);
      const before = repaints.length;
      // Promotion on an empty first frame must keep requesting one more paint so splitFigures runs with holding set.
      expect(crowd.emit([], eye(900), 1, [], null)).toBe(true);
      expect(holding.has(canvas)).toBe(true);
      expect(repaints.length).toBeGreaterThan(before);
      expect(crowd.waiting()).toBe(false);
      // Subsequent empty frame after promotion is idle.
      expect(crowd.emit([], eye(900), 1, [], null)).toBe(false);
      crowd.dispose();

      // Permanent failure must not mark ready or loop forever.
      const failCanvas = new EventTarget();
      const failReader = { dispose() {}, open: () => Promise.reject(new Error("decode failed")) };
      const failed = new LibraryCrowd(data, {}, { compileAsync: () => Promise.resolve(), domElement: failCanvas } as unknown as WebGLRenderer, {} as Camera, failReader);
      await new Promise((r) => setTimeout(r, 20));
      expect(holding.has(failCanvas)).toBe(false);
      expect(failed.waiting()).toBe(false);
      expect(failed.emit([], eye(900), 1, [], null)).toBe(false);
      failed.dispose();
    } finally { stop(); }
  });

  it("lets go of its pictures once the card has them, and opens them again after a graphics reset", async () => {
    const canvas = new EventTarget(), crowd = crowdOf(canvas), { textures } = crowd as unknown as { textures: PeopleTextures };
    const frame = (): unknown => crowd.emit([], eye(900), 1, [], null), taken = crowd.bytes();
    await settled(crowd, frame, () => holding.has(canvas));
    const pictures = () => [textures.picture.value, textures.zones.value] as CompressedTexture[], held = () => pictures().map(({ mipmaps }) => mipmaps[0]!.data.byteLength);
    const first = pictures(), sizes = held(), bytes = crowd.bytes();
    expect(bytes).toBeGreaterThan(taken);
    for (const picture of first) picture.onUpdate!(picture); // As three.js does after an upload.
    expect(held()).toEqual([0, 0]);
    expect(crowd.bytes(), "the card still holds as much").toBe(bytes);
    canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(holding.has(canvas), "until then everybody is drawn as before").toBe(false);
    expect(crowd.waiting()).toBe(true);
    await settled(crowd, frame, () => holding.has(canvas));
    expect(held()).toEqual(sizes);
    for (const picture of pictures()) expect(first).not.toContain(picture);
    crowd.dispose();
    canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(textures.picture.value).toBeNull();
  });

  it("slices picture and zones buffers so readPeople does not retain the raw people.bin ArrayBuffer", () => {
    expect(data.picture.buffer.byteLength).toBe(data.picture.byteLength);
    expect(data.zones.buffer.byteLength).toBe(data.zones.byteLength);
  });
});
