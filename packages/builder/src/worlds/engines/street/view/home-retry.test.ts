// Somebody of an ordinary household whose body, picture or program never comes, on a paused page: the old bodies stay, the
// page rests between a few tries, and the real bodies come as soon as one goes well. Nothing is held twice or given back twice.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bodyOf, HomeLoader, homeCard, wearerOf, type End } from "../../../shared/three/flat-card-test-support.ts";
import { closeHomes, comes, cut, disk, folds, homePage, loadHomes, pass, type HomePage } from "./paused-home-test-support.ts";

interface Made { readonly file: string; back: number }
const lib = vi.hoisted(() => ({ asked: [] as string[], file: (() => undefined) as (name: string) => Promise<void> | undefined, made: [] as Made[], clothes: (() => false) as (file?: string) => boolean, /** The file that is asked for first is read last. */ late: false, later: setTimeout, /** Bodies that are being read and unpacked, which the page's own time knows nothing of; not those that wait for `file`. */ reading: 0 }));
vi.mock("three/examples/jsm/loaders/KTX2Loader.js", () => ({ get KTX2Loader() { return HomeLoader; } }));
vi.mock("../../../shared/three/scene-renderer.ts", async (original) => ({ ...await original<object>(), sceneRenderer: (canvas: HTMLCanvasElement) => homeCard(canvas) }));
vi.mock("#library-people", async (original) => {
  const { loadPeopleFile } = await original<{ loadPeopleFile(name: string): Promise<Uint8Array> }>();
  return { loadPeopleFile: async (name: string) => { if (name === "people") return loadPeopleFile(name); lib.asked.push(name); lib.reading--; try { await lib.file(name); } finally { lib.reading++; }
    while (lib.late && name === lib.asked[0] && lib.made.length < 2) await new Promise((next) => lib.later(next, 1));
    return loadPeopleFile(name); } };
});
vi.mock("../../../shared/three/library/index.ts", async (original) => {
  const real = await original<{ loadResidentBody(...args: [string, ...unknown[]]): Promise<{ rows: { mesh: object }; dispose(): void } | undefined> }>();
  return { ...real, loadResidentBody: async (...args: [string, ...unknown[]]) => {
    lib.reading++;
    const body = await bodyOf(args[0], () => real.loadResidentBody(...args)).finally(() => { lib.reading--; });
    if (!body) return body;
    const made: Made = { file: args[0], back: 0 }; lib.made.push(made);
    return { ...body, dispose() { made.back++; body.dispose(); } };
  } };
});
vi.mock("../../../shared/three/flat-apparel.ts", async (original) => {
  const real = await original<{ clothes(...args: [object, ...unknown[]]): void }>();
  return { ...real, clothes: (...args: [object, ...unknown[]]) => { if (lib.clothes(wearerOf(args[0]))) throw new Error("no clothes"); real.clothes(...args); } };
});

const HOFFMANN = "home-hoffmann";
/** The first of the three to be asked for fails the first `times` times; the other two are well, whoever of them comes first. */
const kinds: Record<string, (page: HomePage, times: number) => void> = {
  "a file refused": (_, times) => { byFile(times, () => Promise.reject(new Error("no file"))); },
  "a file that hangs": (_, times) => { byFile(times, () => new Promise(() => {})); },
  "a picture refused": ({ card }, times) => { card.picture = ends("refused", times, 2); },
  "a picture that hangs": ({ card }, times) => { card.picture = ends("never", times, 2); },
  "clothes that throw": (_, times) => { lib.clothes = first(times); },
  "a compile that throws": ({ card }, times) => { card.program = ends("throws", times); },
  "a compile refused": ({ card }, times) => { card.program = ends("refused", times); },
  "a compile that hangs": ({ card }, times) => { card.program = ends("never", times); },
  "a first drawing that throws": ({ card }, times) => { card.drawing = ends("throws", times); },
};
/** Whether it is the turn of the first person to fail. `each`: how many there are to a try, of which the first fails. */
function first(times: number, each = 1): (file?: string) => boolean {
  let n = 0;
  return (file) => { if (file === undefined || file !== lib.asked[0]) return false; const at = n++; return at % each === 0 && at / each < times; };
}
function ends(end: End, times: number, each?: number): (file?: string) => End { const fails = first(times, each); return (file) => fails(file) ? end : "well"; }
function byFile(times: number, end: () => Promise<void>): void {
  let first: string | undefined, n = 0;
  lib.file = (name) => { if (name === "people") return undefined; first ??= name; return name === first && n++ < times ? end() : undefined; };
}
const hangs = (kind: string): boolean => kind.endsWith("hangs");
const loaded = (page: HomePage) => (): boolean => page.card.near === 3;
/** How often each body was given back that is not in use any more; and that those in use never were. */
const backs = (inUse: number): number[] => { const back = lib.made.map((made) => made.back).sort(); expect(back.slice(0, inUse)).toEqual(Array(inUse).fill(0)); return [...new Set(back.slice(inUse))]; };
const paintsIn = async (page: HomePage, ms: number): Promise<number> => { const { paints } = page; await pass(ms); return page.paints - paints; };
const unheard: unknown[] = [], hear = (e: unknown): void => { unheard.push(e); };

beforeAll(async () => { disk.busy = () => lib.reading > 0; await loadHomes(); }, 60_000);
beforeEach(() => { Object.assign(lib, { file: () => undefined, clothes: () => false, late: false }); lib.asked.length = lib.made.length = unheard.length = cut.length = 0; process.on("unhandledRejection", hear); vi.useFakeTimers(); });
afterEach(async () => {
  closeHomes(); await pass(1000); expect(cut, "no frame is cut off").toEqual([]);
  expect(folds.left).toBe(0); expect(backs(0).every((n) => n === 1), "each body given back once").toBe(true); expect(unheard).toEqual([]); expect(vi.getTimerCount()).toBe(0);
  process.off("unhandledRejection", hear); vi.useRealTimers();
});

it("shows all three and rests where all is well", async () => {
  const page = homePage(); await comes(loaded(page)); await pass(600);
  expect(await paintsIn(page, 30_000)).toBe(0); expect(page.card.plain).toBe(0); expect(page.holds()).toEqual([6, 1]); expect(lib.asked).toHaveLength(3); expect(vi.getTimerCount()).toBe(0);
});

describe.each(Object.entries(kinds))("%s", (kind, fail) => {
  it("leaves the old bodies and a page at rest, and is tried less and less", async () => {
    const page = homePage(), { card } = page;
    fail(page, Infinity); await pass(40_000);
    const tries = lib.asked.length, paints = await paintsIn(page, 120_000);
    expect(paints, "of 7500 frames").toBeLessThanOrEqual(16);
    expect(card.near).toBe(0); expect(card.plain).toBeGreaterThan(0); expect(page.holds(), "the two who are well").toEqual([4, 1]); expect(folds.left).toBe(2);
    expect(backs(2).every((n) => n === 1)).toBe(true); expect(lib.asked.slice(1).filter((name) => name !== lib.asked[0]), "asked for once").toHaveLength(2);
    if (kind === "a file that hangs") expect(lib.asked, "two of the one, then no more").toHaveLength(4);
    else if (kind === "a picture that hangs") expect(card.late, "two of the one, then no more").toHaveLength(2);
    else if (kind === "a compile that hangs") expect(card.late, "two of the one, then no more").toHaveLength(2);
    else expect(lib.asked.length - tries, "one a minute").toBeLessThanOrEqual(3);
    expect(vi.getTimerCount(), "the one wake").toBe(1);
  });

  it("brings the real bodies of all three after one bad try, and rests again", async () => {
    const page = homePage();
    fail(page, 1); await pass(hangs(kind) ? 14_000 : 4000); expect(page.card.near).toBe(0);
    await pass(12_000); expect(page.card.near).toBe(3); expect(page.card.plain).toBe(0);
    expect(await paintsIn(page, 120_000)).toBe(0); expect(page.holds()).toEqual([6, 1]); expect(folds.left).toBe(3); expect(vi.getTimerCount()).toBe(0);
    expect(backs(3).every((n) => n === 1)).toBe(true);
  });
});

it.each(Object.keys(kinds).filter((kind) => !kind.startsWith("a file")))("%s is the matter of one person, also where the others come first", async (kind) => {
  const page = homePage(); lib.late = true;
  kinds[kind]!(page, Infinity); await pass(40_000);
  expect(lib.made.slice(0, 2).map(({ file }) => file), "the first asked comes last").not.toContain(lib.asked[0]);
  expect(lib.asked.slice(1).filter((name) => name !== lib.asked[0]), "asked for once").toHaveLength(2);
  expect(lib.asked.length, "and the one again").toBeGreaterThan(3); expect(page.card.near).toBe(0); expect(page.holds(), "the two who are well").toEqual([4, 1]);
});

it("gives the file, the picture and the program 15 seconds together", async () => {
  let come = (): void => {}, first: string | undefined;
  lib.file = (name) => { if (name === "people" || first) return undefined; first = name; return new Promise<void>((done) => { come = done; }); };
  const page = homePage(), { card } = page;
  await pass(10_000); card.program = () => "never"; const { programs } = card; come();
  await comes(() => card.programs > programs); await pass(3000); expect(backs(3)).toEqual([]);
  await pass(2500); expect(backs(2), "given back after 15 s, not after 25").toEqual([1]);
});

it("gives back once what comes after its time, and then has a place for the next try", async () => {
  const comers: (() => void)[] = []; let first: string | undefined;
  lib.file = (name) => { if (name === "people") return undefined; first ??= name; return name === first && comers.length < 2 ? new Promise<void>((done) => { comers.push(done); }) : undefined; };
  const page = homePage();
  await pass(100_000); expect(comers).toHaveLength(2); expect(lib.asked).toHaveLength(4);
  for (const come of comers) come();
  await comes(() => lib.made.length === 4); await pass(200); expect(backs(2)).toEqual([1]); expect(page.holds()).toEqual([4, 1]);
  await pass(62_000); expect(page.card.near).toBe(3); expect(backs(3)).toEqual([1]);
});

const ways: Record<string, (page: HomePage) => void> = {
  "the room is left": (page) => { page.enter(); }, "another home opens": (page) => { page.enter(HOFFMANN); }, "the canvas closes": (page) => { page.close(); },
};
describe.each(Object.entries(ways))("when %s", (way, go) => {
  // Two people sleep on that floor of the other home.
  const after = way === "another home opens" ? 2 : 0;
  it.each(["a file that hangs", "a picture that hangs", "a compile that hangs", "a picture refused"])("nothing is left of %s", async (kind) => {
    const page = homePage(), { card } = page, comers: (() => void)[] = [];
    kinds[kind]!(page, 1);
    if (kind === "a file that hangs") byFile(1, () => new Promise((done) => { comers.push(done); }));
    await pass(3000); expect(card.near).toBe(0);
    go(page); await pass(2000);
    expect(page.holds()).toEqual([2 * after, after && 1]); expect(folds.left).toBe(after); expect(card.near).toBe(after);
    for (const come of [...comers, ...card.late]) come();
    expect(await paintsIn(page, 120_000), "no wake; a late file may tell of its pictures once").toBeLessThanOrEqual(comers.length);
    expect(page.holds()).toEqual([2 * after, after && 1]); expect(folds.left).toBe(after); expect(vi.getTimerCount()).toBe(0);
    expect(backs(after)).toEqual([1]);
  });
});

it("asks at once for the person who takes the place of one who failed", async () => {
  const page = homePage();
  kinds["a file refused"]!(page, Infinity); await pass(1000);
  const { length } = lib.asked; lib.file = () => undefined;
  // Long before the pause of the one who failed is over.
  page.recast(); await pass(2500);
  expect(lib.asked.length).toBeGreaterThan(length); expect(page.card.near).toBe(3);
  expect(await paintsIn(page, 120_000)).toBe(0); expect(vi.getTimerCount()).toBe(0); expect(page.holds()).toEqual([6, 1]);
});

it("comes and goes many times past a decoder that hangs, and is not kept out by it", async () => {
  const page = homePage(), { card } = page;
  card.picture = () => "never";
  for (let i = 0; i < 4; i++) { page.enter("home-becker"); await pass(1000); page.enter(); await pass(200); expect(page.holds()).toEqual([0, 0]); }
  card.picture = () => "well"; page.enter("home-becker"); await comes(loaded(page));
});

it("keeps no healthy one out: three who wear one file, and one who is visited again and again while it is on its way", async () => {
  const comers: (() => void)[] = [], page = homePage(), slow = (): Promise<void> => new Promise((done) => { comers.push(done); });
  await comes(loaded(page));
  lib.file = slow;
  const room = page.card.namesakes(["a", "b", "c"], "jumper-white"); room.frame(); await pass(3000);
  expect(comers, "none was refused").toHaveLength(3); for (const come of comers.splice(0)) come();
  await comes(() => room.frame() === 3); room.dispose();
  page.enter(); await pass(200);
  for (let i = 0; i < 4; i++) { page.enter("home-becker"); await pass(500); page.enter(); await pass(100); }
  page.enter("home-becker"); await pass(500); const { asked } = lib; expect(asked, "3 + 3 + 5 visits of 3").toHaveLength(21);
  for (const come of comers) come();
  await comes(loaded(page)); expect(asked).toHaveLength(21); expect(page.holds()).toEqual([6, 1]);
});

it("begins no more than six at once for one file, however often a room with a hung file is opened", async () => {
  const page = homePage(); lib.file = (name) => name === "people" ? undefined : new Promise(() => {});
  page.enter(); await pass(200); lib.asked.length = 0;
  for (let i = 0; i < 20; i++) { page.enter("home-becker"); await pass(200); page.enter(); await pass(200); }
  expect(lib.asked).toHaveLength(18);
  await pass(20_000); page.enter("home-becker"); await pass(120_000); expect(lib.asked, "and none after").toHaveLength(18);
});

it("gives back what a decoder hands over twice, or after it was closed", async () => {
  const page = homePage(), { card } = page; card.picture = () => "twice";
  await comes(loaded(page)); expect(card.pictures.made).toBe(12); expect(page.holds()).toEqual([6, 1]);
  page.enter(); await pass(200); expect(page.holds()).toEqual([0, 0]);
  card.picture = () => "never"; card.says = true; page.enter("home-becker"); await pass(1000); page.enter(); await pass(200);
  expect(card.late).toHaveLength(6); for (const come of card.late) come();
  await pass(1000); expect(card.pictures.made).toBe(18); expect(page.holds()).toEqual([0, 0]);
});

it("is a matter of one canvas, with the same household on both", async () => {
  const one = homePage(); kinds["a picture refused"]!(one, 1); await pass(3000);
  const other = homePage(); kinds["a compile refused"]!(other, 2); const well = homePage(); await pass(1500);
  expect([one, other, well].map(({ card }) => card.near)).toEqual([0, 0, 3]);
  const { programs } = other.card;
  await pass(1500); expect(one.card.near).toBe(3); expect(other.card.programs, "not by the wake of the first").toBe(programs);
  one.close(); await pass(3500); expect(other.card.near).toBe(0); expect(other.card.programs, "by its own").toBe(programs + 1);
  await pass(8000); expect(other.card.programs, "its second pause is longer").toBe(programs + 1);
  await pass(3500); expect([other, well].map(({ card }) => card.near)).toEqual([3, 3]); expect(well.card.asked).toBe(6); expect(one.holds()).toEqual([0, 0]);
});

describe("the mattresses, programs of the room itself", () => {
  /** The first of them fails the first `times` times. */
  const faults: Record<string, (card: HomePage["card"], times: number) => void> = {
    "a program that throws": ({ beds }, times) => { beds.program = (n) => n < times ? "throws" : "well"; },
    "a first drawing that throws": ({ beds }, times) => { beds.drawing = (n) => n < times ? "throws" : "well"; },
    "a program that hangs": ({ beds }, times) => { beds.program = (n) => n < times ? "never" : "well"; },
  };
  const throwing = Object.keys(faults).filter((kind) => !hangs(kind));

  it("are drawn all the same where the program is refused", async () => {
    const page = homePage(), { card } = page; card.beds.program = () => "refused";
    await comes(loaded(page)); await pass(600); expect(card.beds.drawings).toBe(2);
    expect(await paintsIn(page, 30_000)).toBe(0); expect(card.plain).toBe(0); expect(vi.getTimerCount()).toBe(0);
  });

  it.each(throwing)("%s for ever: the old bodies stay, a few tries, the three stay loaded", async (kind) => {
    const page = homePage(), { card } = page; faults[kind]!(card, Infinity); await pass(20_000);
    const { programs } = card.beds; expect(await paintsIn(page, 120_000), "of 7500 frames").toBeLessThanOrEqual(12);
    expect(card.beds.programs).toBeGreaterThan(programs); expect(card.beds.programs - programs).toBeLessThanOrEqual(4); expect(card.beds.given.size, "always the same one").toBe(1);
    expect(card.near).toBe(0); expect(card.plain).toBeGreaterThan(0); expect(page.holds()).toEqual([6, 1]); expect(vi.getTimerCount(), "the one wake").toBe(1);
  });

  it.each(throwing)("%s once: all three come after the pause", async (kind) => {
    const page = homePage(), { card } = page; faults[kind]!(card, 1); await pass(4000); expect(card.near).toBe(0);
    await pass(4000); expect(card.near).toBe(3); expect(await paintsIn(page, 60_000)).toBe(0); expect(page.holds()).toEqual([6, 1]); expect(vi.getTimerCount()).toBe(0);
  });

  it("a program that hangs is asked for once: the page paints for 15 s, rests, and goes on when it comes", async () => {
    const page = homePage(), { card } = page; faults["a program that hangs"]!(card, 1);
    expect(await paintsIn(page, 14_000), "not ready yet, as ever").toBeGreaterThan(800); await pass(3000);
    expect(await paintsIn(page, 120_000)).toBe(0); expect(card.beds.programs).toBe(1); expect(card.near).toBe(0); expect(card.plain).toBeGreaterThan(0); expect(vi.getTimerCount()).toBe(0);
    for (const come of card.late) come();
    await comes(loaded(page)); await pass(600); expect(await paintsIn(page, 60_000)).toBe(0); expect(page.holds()).toEqual([6, 1]);
  });

  it.each(Object.keys(ways).flatMap((way) => Object.keys(faults).map((kind) => [way, kind] as const)))("when %s nothing is left of %s", async (way, kind) => {
    const page = homePage(), { card } = page, after = way === "another home opens" ? 2 : 0; faults[kind]!(card, 1); await pass(hangs(kind) ? 17_000 : 3000);
    expect(card.near).toBe(0); const [first] = card.beds.given.keys();
    ways[way]!(page); await pass(2000); expect(card.beds.given.get(first!), "given back once").toBe(1);
    for (const come of card.late) come();
    expect(await paintsIn(page, 60_000)).toBe(0); expect(card.near).toBe(after); expect(page.holds()).toEqual([2 * after, after && 1]); expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["a program that throws", "a program that hangs"])("%s beside a person whose file fails: each in its own time, then all", async (kind) => {
    const page = homePage(), { card } = page; faults[kind]!(card, 1); byFile(2, () => Promise.reject(new Error("no file")));
    await pass(8000); expect(card.near).toBe(0); expect(page.holds()).toEqual([4, 1]); for (const come of card.late) come();
    await pass(12_000); expect(card.near).toBe(3); expect(await paintsIn(page, 60_000)).toBe(0); expect(page.holds()).toEqual([6, 1]); expect(vi.getTimerCount()).toBe(0);
  });

  it("are a matter of one canvas", async () => {
    const one = homePage(), well = homePage(); faults["a program that throws"]!(one.card, 1); await pass(3000);
    expect([one, well].map(({ card }) => card.near)).toEqual([0, 3]); one.close();
    expect(await paintsIn(well, 60_000)).toBeLessThanOrEqual(1); expect(vi.getTimerCount()).toBe(0);
  });
});
