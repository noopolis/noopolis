// Pictures and programs of the people that never come: everybody keeps the body they had, what came is given back, and
// nothing goes on waiting. In a modern city as in a full house.
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { LibraryCrowd } from "./crowd.ts";
import { loadPeopleFile } from "./files-node.ts";
import { holding, onLibraryLoaded, type Figure } from "./frame.ts";
import { framesOf, type House } from "./house-frame.ts";
import { houseCrowd } from "./house-crowd.ts";
import { readPeople, type PeopleData } from "./pack.ts";
import { cardOf, lens, Pictures, soon } from "./pictures-test-support.ts";

let data: PeopleData, romans: PeopleData, pictures: Pictures;
beforeAll(async () => { data = await readPeople((await loadPeopleFile("people"))!); romans = await readPeople((await loadPeopleFile("romans"))!); });
beforeEach(() => { pictures = new Pictures(); pictures.folds(); });
afterEach(() => { vi.unstubAllGlobals(); });
const view = { right: [1, 0, 0], down: [0, -1, 0], front: [0, 0, 1], scale: 1, ox: 0, oy: 0, w: 1280, h: 720, perspective: { eye: [0, 0, 0], focal: 900, near: .1, far: 900 } } as never;
const close = (id = "crowd.1", x = 0): Figure => ({ id, x, y: 0, z: -1.5, ahead: 1, across: 0, unit: .42, act: "stand", stride: 0, room: 0 });
const reader = (): { open: Pictures["open"]; dispose(): void } => ({ open: pictures.open, dispose() {} });
const frame = (crowd: LibraryCrowd, people: Figure[] = [close()]): boolean => crowd.emit(people, view, 1, [], null);
/** A crowd whose two shared pictures and programs are on the card. */
async function held(compile?: (what: unknown) => Promise<unknown>, canvas = new EventTarget()): Promise<LibraryCrowd> {
  let first = true;
  const crowd = new LibraryCrowd(data, {}, cardOf(canvas, (what) => { if (first) { first = false; return Promise.resolve(); } return compile ? compile(what) : Promise.resolve(); }), lens, reader());
  await soon(); frame(crowd, []);
  expect(holding.get(canvas)).toBe(data); expect(pictures.left).toBe(2);
  return crowd;
}
const settles = async (crowd: LibraryCrowd, people?: Figure[]): Promise<void> => { await expect.poll(() => { frame(crowd, people); return crowd.waiting(); }, { timeout: 5000, interval: 5 }).toBe(false); };

it("wears a near body once all of it is in, and gives it back at the end", async () => {
  const crowd = await held();
  await settles(crowd);
  expect([...crowd.near.bodies.values()].map((b) => b?.ready())).toEqual([true]); expect(crowd.sizes[0]!.count).toBe(0);
  crowd.dispose(); expect(pictures.left).toBe(0);
});

it.each([["a picture", 2], ["the zones", 3]])("keeps the far body where %s of a near one never comes, and gives the others back", async (_, bad) => {
  const crowd = await held();
  pictures.fail = (n) => n === bad;
  await settles(crowd);
  expect([...crowd.near.bodies.values()]).toEqual([null]); expect(crowd.sizes[0]!.count, "the full far body").toBe(1);
  expect(pictures.left).toBe(2);
  const { asked } = pictures;
  for (let i = 0; i < 5; i++) { frame(crowd); await soon(); }
  expect(pictures.asked, "asks once").toBe(asked); expect(crowd.waiting()).toBe(false);
  crowd.dispose(); expect(pictures.left).toBe(0);
});

it("does so for the folds, and gives back what comes after they failed", async () => {
  const crowd = await held();
  pictures.folds(() => true); pictures.hold = true;
  await settles(crowd);
  expect([...crowd.near.bodies.values()]).toEqual([null]);
  pictures.release(); await soon();
  expect(pictures.made).toBe(4); expect(pictures.left).toBe(2);
  crowd.dispose(); expect(pictures.left).toBe(0);
});

it("does so for a program that does not compile, also with pictures still on their way", async () => {
  const crowd = await held(() => Promise.reject(new Error("no program")));
  pictures.hold = true;
  await settles(crowd);
  expect([...crowd.near.bodies.values()]).toEqual([null]);
  pictures.release(); await soon();
  expect(pictures.left).toBe(2);
  crowd.dispose(); expect(pictures.left).toBe(0);
});

it("does so for a picture that fails after the program is ready", async () => {
  const crowd = await held();
  pictures.hold = pictures.failsLate = true; pictures.fail = (n) => n === 3;
  await expect.poll(() => { frame(crowd); return [...crowd.near.bodies.values()].map((b) => b?.ready()); }).toEqual([false]);
  expect(crowd.waiting()).toBe(true);
  pictures.release(); await soon();
  expect([...crowd.near.bodies.values()], "without another frame").toEqual([null]); expect(crowd.waiting()).toBe(false); expect(pictures.left).toBe(2);
  crowd.dispose(); expect(pictures.left).toBe(0);
});

it("gives the others back while the program is still on its way", async () => {
  let end = (): void => {};
  const crowd = await held(() => new Promise<void>((done) => { end = done; }));
  pictures.fail = (n) => n === 2;
  await expect.poll(() => { frame(crowd); return pictures.asked; }).toBe(4);
  await soon(); expect(pictures.left).toBe(2);
  end(); await settles(crowd); expect([...crowd.near.bodies.values()]).toEqual([null]);
  crowd.dispose(); expect(pictures.left).toBe(0);
});

it("goes on with the next body after one that failed", async () => {
  const crowd = await held(), people = Array.from({ length: 12 }, (_, i) => close("crowd." + i, i * .1 - .5));
  pictures.fail = (n) => n === 2;
  await settles(crowd, people);
  const all = [...crowd.near.bodies.values()];
  expect(all.filter((b) => b === null)).toHaveLength(1); expect(all.filter((b) => b?.ready()).length).toBeGreaterThan(2);
  crowd.dispose(); expect(pictures.left).toBe(0);
});

it.each([["resolves", true], ["fails", false]])("gives a body back at once when its crowd goes while it compiles, and stays quiet when that %s", async (_, good) => {
  let end = (): void => {}, compiling = 0;
  const crowd = await held(() => new Promise<void>((done, failed) => { compiling++; end = () => good ? done() : failed(new Error("no program")); }));
  await expect.poll(() => { frame(crowd); return compiling; }).toBe(1);
  await soon();
  expect(pictures.left).toBe(5);
  crowd.dispose();
  expect(pictures.left, "nothing waits for the program").toBe(0);
  const told = vi.fn(), stop = onLibraryLoaded(told);
  end(); await soon(); stop();
  expect(crowd.near.bodies.size).toBe(0); expect(pictures.left).toBe(0); expect(told).not.toHaveBeenCalled();
});

it.each([["fails", () => Promise.reject(new Error("no program"))], ["throws", () => { throw new Error("no program"); }]])("draws nobody and gives the shared pictures back when the first program %s", async (_, compile) => {
  const canvas = new EventTarget();
  pictures.hold = true;
  const crowd = new LibraryCrowd(data, {}, cardOf(canvas, compile), lens, reader()), list: never[] = [];
  await soon();
  pictures.release(); await soon();
  expect(crowd.emit([close()], view, 1, list, null)).toBe(false); expect(list).toEqual([]);
  expect(holding.has(canvas)).toBe(false); expect(crowd.waiting()).toBe(false); expect(pictures.left).toBe(0);
  canvas.dispatchEvent(new Event("webglcontextrestored")); await soon();
  expect(pictures.left, "also after a graphics reset").toBe(0);
  crowd.dispose();
});

it("gives the other shared picture back when one never comes, early or late", async () => {
  for (const late of [false, true]) {
    pictures = new Pictures(); pictures.fail = (n) => n === 0; pictures.hold = late;
    const crowd = new LibraryCrowd(data, {}, cardOf(new EventTarget()), lens, reader());
    await soon(); expect(crowd.waiting()).toBe(false); expect(frame(crowd)).toBe(false);
    pictures.release(); await soon();
    expect(pictures.made).toBe(1); expect(pictures.left).toBe(0);
    crowd.dispose();
  }
});

it("does not go on drawing a still house for a body that never comes", async () => {
  const canvas = new EventTarget(), Crowd = houseCrowd(() => {}, reader()), crowd = new Crowd(romans, {}, cardOf(canvas), lens), again = vi.fn();
  const house: House = { at: new Float32Array([0, -.5, -1.5]), ahead: new Float32Array([1, 0]), unit: .42, blocks: [{ first: 0, count: 1 }], who: [{ person: romans.persons[0]!, carry: "none", size: 1, offset: 0, inks: [1, 1, 1, 1] }] };
  const draw = (): number => { const walkers: Figure[] = [close("guest.1", .3)], list: never[] = []; framesOf.set(walkers, { house, seen: [0], there: new Uint8Array([1]), does: () => 0, walkers, again }); crowd.emit(walkers, view, 1, list, null); return list.length; };
  expect(draw(), "nobody close by without pictures").toBe(0); await soon(80); expect(again).not.toHaveBeenCalled(); expect(draw()).toBe(0); expect(draw()).toBeGreaterThan(0);
  expect(holding.get(canvas)).toBe(romans);
  pictures.folds(() => true);
  const { near } = (crowd as unknown as { crowd: LibraryCrowd }).crowd;
  await expect.poll(() => { draw(); return near.bodies.size; }, { timeout: 5000 }).toBeGreaterThan(0);
  await expect.poll(() => { draw(); return near.waiting(); }, { timeout: 5000 }).toBe(false);
  await soon(80); again.mockClear();
  draw(); draw(); await soon(80);
  expect(new Set(near.bodies.values())).toEqual(new Set([null])); expect(again).not.toHaveBeenCalled();
  crowd.dispose(); expect(pictures.left).toBe(0);
});
