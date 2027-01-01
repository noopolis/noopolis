// One crowd in a venue at a time: the old figures until the card of this canvas holds the Romans, then only those, with
// the fighters and those close by. Also after a picture that never came, from afar and back, and from city to city.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setRenderLook } from "../../../core/index.ts";
import { standInCanvas } from "../../../core/canvas-test-support.ts";
import { eyeCamera, type SceneCamera } from "../../../shared/layout/index.ts";
import { framesOf, guest, handedOver, StreetPeople } from "../../../shared/three/library/house-test-support.ts";
import { cardOf, lens, Pictures, soon } from "../../../shared/three/library/pictures-test-support.ts";
import { libraryPeople, loadedPeople, requestLibrary, romansIn } from "../../../shared/three/index.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { AMPHITHEATRE_CROWD } from "../layout/pompeii-amphitheatre-life.ts";
import { AMPHITHEATRE, venueBuilding } from "../layout/pompeii-venue-schedule.ts";
import { colosseumDraw, colosseumPeople, loadColosseum } from "./colosseum.ts";
import { loadVenuePeople, venueStands } from "./night-street-life.ts";

let pictures: Pictures;
vi.mock("three/examples/jsm/loaders/KTX2Loader.js", () => ({ KTX2Loader: class {
  setWorkerLimit(): this { return this; } detectSupport(): this { return this; } dispose(): void {}
  parse(_: unknown, done: (t: unknown) => void, failed: (e: unknown) => void): void { pictures.open().then(done, failed); }
} }));

const map = cityMap("pompeii"), [x, z] = AMPHITHEATRE_CROWD.shell(map, venueBuilding(map, AMPHITHEATRE)!), WIDE = 60, FOCAL = eyeCamera([0, 0, 0], 0, 0, WIDE, 4000, 4000, 9000).perspective!.focal, SHOW = 905;
/** Straight over the house, from where somebody nearest is this many pixels tall. */
const from = (px: number): SceneCamera => eyeCamera([x, 1.75 * FOCAL / M / px, z], 0, Math.PI / 2, WIDE, 4000, 4000, 9000);

/** One street view: its canvas, its crowd, and a frame of it as the painter and the renderer make it. */
function street() {
  const canvas = standInCanvas(), people = new StreetPeople(), again = vi.fn();
  const frame = (px = 30, overview = false) => {
    guest.now = undefined;
    const drawn = venueStands(map, SHOW, from(px), undefined, new Map(), again, canvas), now = handedOver(), list: unknown[] = [], figures = now?.figures.length ?? 0, staged = now?.staged?.size ?? 0;
    const more = now ? people.use(() => new now.library.Crowd(now.library.data, {}, cardOf(canvas), lens)).emit(now.figures, from(px) as never, 1, list as never, null) : (people.away(true, overview), false);
    return { old: drawn.poses.length + drawn.items.length > 100, figures, staged, seats: !!now && framesOf.has(now.figures), draws: list.length, more, asks: !!now };
  };
  const loads = async (): Promise<void> => { for (let i = 0; i < 400 && !libraryPeople(canvas, true); i++) { expect(frame()).toMatchObject(OLD); await soon(); } expect(libraryPeople(canvas, true)).toBeDefined(); };
  return { canvas, people, again, frame, loads };
}
/** Only the old figures: nobody of theirs is taken out, and none of the others is drawn. */
const OLD = { old: true, figures: 0, staged: 0, seats: false, draws: 0 };
const isNew = (f: ReturnType<ReturnType<typeof street>["frame"]>): void => { expect(f).toMatchObject({ old: false, seats: true, staged: 13 }); expect(f.figures).toBeGreaterThanOrEqual(13); expect(f.draws).toBeGreaterThan(0); };

beforeAll(async () => {
  setRenderLook("detailed"); await loadVenuePeople(); venueStands(map, SHOW, from(30), undefined, new Map(), () => {}, standInCanvas());
  while (!romansIn(() => {})) await soon(10);
  requestLibrary(); while (!loadedPeople()) await soon(10);
  await vi.waitFor(() => { guest.now = undefined; venueStands(map, SHOW, from(30), undefined, new Map(), () => {}, standInCanvas()); expect(handedOver()).toBeDefined(); }, 20_000);
}, 60_000);
beforeEach(() => { pictures = new Pictures(); pictures.folds(); });
afterEach(() => { vi.useRealTimers(); });

describe("the amphitheatre of Pompeii during its show", () => {
  it("keeps the old figures while the pictures come, and changes everybody in one frame", async () => {
    const { frame, loads, again, people } = street();
    pictures.hold = true;
    for (let i = 0; i < 4; i++) { expect(frame()).toMatchObject({ ...OLD, more: true }); await soon(); }
    await soon(80); expect(again, "the crowd itself asks for the next frame").not.toHaveBeenCalled();
    pictures.release();
    await loads(); isNew(frame());
    people.dispose(); expect(frame()).toMatchObject(OLD); people.dispose();
  });
  it("keeps them when a picture never comes, asks for no more frames, and is well again after a way round", async () => {
    const { frame, loads, again, people } = street();
    pictures.fail = (n) => n === 1;
    frame(); await soon();
    for (let i = 0; i < 4; i++) expect(frame()).toMatchObject({ ...OLD, more: false });
    await soon(80); expect(again).not.toHaveBeenCalled(); expect(pictures.asked).toBe(2); expect(pictures.left).toBe(0);
    expect(frame(3, true).asks).toBe(false);
    pictures.fail = () => false;
    await loads(); isNew(frame()); people.dispose();
  });
  it("asks each canvas for itself", async () => {
    const one = street(), other = street();
    await one.loads(); isNew(one.frame());
    pictures.hold = true;
    expect(other.frame()).toMatchObject(OLD); isNew(one.frame()); expect(other.frame()).toMatchObject(OLD);
    one.people.dispose(); other.people.dispose();
  });
  it("leaves the house from afar with its files in, gives it back, and comes again", async () => {
    const { canvas, frame, loads, people } = street();
    await loads(); isNew(frame());
    expect(frame(6, true)).toMatchObject({ ...OLD, asks: false }); expect(libraryPeople(canvas, true)).toBeUndefined(); expect(pictures.left).toBe(0);
    await loads(); isNew(frame());
    vi.useFakeTimers();
    expect(frame(6)).toMatchObject({ ...OLD, asks: false }); expect(libraryPeople(canvas, true), "kept for a while on the ground").toBeDefined();
    vi.advanceTimersByTime(12_001); expect(libraryPeople(canvas, true)).toBeUndefined(); expect(pictures.left).toBe(0);
    people.dispose();
  });
  it("does not flicker where people are eight pixels tall", async () => {
    const { frame, loads, people } = street(), shows = (heights: number[]): boolean[] => heights.map((px) => frame(px).asks);
    expect(shows([7.9, 7.95])).toEqual([false, false]);
    await loads();
    expect(shows([8.1, 7.9, 8.1, 7.9, 7])).toEqual([true, true, true, true, true]);
    expect(shows([6.7, 6.9, 6.7, 7.9])).toEqual([false, false, false, false]);
    expect(shows([8.1, 7.9])).toEqual([true, true]);
    people.dispose();
  });
  it("starts anew from city to city on one canvas", async () => {
    const { canvas, frame, loads, people } = street();
    await loads(); isNew(frame()); people.dispose();
    expect(libraryPeople(canvas, true)).toBeUndefined();
    const modern = loadedPeople()!, berlin = new StreetPeople(), draw = (): boolean => berlin.use(() => new modern.Crowd(modern.data, {}, cardOf(canvas), lens)).emit([], from(30) as never, 1, [], null);
    pictures.hold = true; draw();
    expect(libraryPeople(canvas)).toBeUndefined(); pictures.release(); await soon(); draw();
    expect(libraryPeople(canvas)).toBe(modern); expect(libraryPeople(canvas, true)).toBeUndefined();
    berlin.dispose(); expect(pictures.left).toBe(0); expect(libraryPeople(canvas)).toBeUndefined();
    await loads(); isNew(frame()); people.dispose(); expect(pictures.left).toBe(0);
  });
});

it("the Colosseum changes its house and its fighters in one frame too", async () => {
  const rome = cityMapFor("rome"), [l, r, n, f] = rome.buildings.find(({ name }) => name === "Amphitheatrum Flavium")!.box, camera = eyeCamera([(l + r) / 2, 32, (n + f) / 2 + 30], 0, .82, 60, 1280, 800, 4000);
  const pane = Object.assign(new EventTarget(), { dataset: {} }) as unknown as HTMLElement, canvas = standInCanvas(), crowd = new StreetPeople(), holds = (): boolean => !!libraryPeople(canvas, true);
  await loadColosseum(rome);
  const scene = () => ({ camera, pane, open: undefined, ghosts: undefined, minute: 787, weather: { sun: 1, rain: 0, wind: .9 }, sun: [0, .6, .8], id: "arena", place: { shell: { first: 30, end: 90 } }, again: () => {} });
  await vi.waitFor(() => { expect(colosseumDraw(rome, scene)).toBeDefined(); });
  const frame = () => {
    guest.now = undefined;
    const old = colosseumPeople(rome, 787, camera, canvas)!, now = handedOver(), figures = now?.figures.length ?? 0;
    if (now) crowd.use(() => new now.library.Crowd(now.library.data, {}, cardOf(canvas), lens)).emit(now.figures, camera as never, 1, [], null);
    return { old: old.items.length > 0, figures };
  };
  pictures.hold = true;
  await vi.waitFor(() => { expect(frame()).toEqual({ old: true, figures: 0 }); });
  pictures.release(); await soon();
  expect(holds()).toBe(false); expect(frame(), "the frame that takes them").toEqual({ old: true, figures: 0 }); expect(holds()).toBe(true);
  expect(frame().old).toBe(false);
  await vi.waitFor(() => { const { old, figures } = frame(); expect(old).toBe(false); expect(figures).toBeGreaterThan(5); }, 20_000);
  // The next canvas finds the fighters' code there: they come in the same frame as the house.
  crowd.dispose(); expect(frame()).toEqual({ old: true, figures: 0 }); await soon(); expect(frame()).toEqual({ old: true, figures: 0 }); expect(holds()).toBe(true);
  const { old, figures } = frame(); expect(old).toBe(false); expect(figures).toBeGreaterThan(5);
  crowd.dispose();
});
