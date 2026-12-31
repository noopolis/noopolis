// What a slow city taught the page about its detail ends with that city, and with the display it was shown on.
import assert from "node:assert/strict";
import { test, vi, type TestContext } from "vitest";
import { validateSociety, type Society } from "@noopolis/model";
import { pinLook, pinQuality } from "../../../core/index.ts";
import { pompeiiSociety, romeSociety } from "../../../../simulation/cities/index.ts";
import { noteFrame, strained, streetPixelRatio, takePicture, zoomDetail, zoomVertices } from "../../../shared/three/index.ts";
import { prepareStreetOpening } from "./street-opening.ts";
import type { StreetUi } from "./street-view-types.ts";

const rome = validateSociety(romeSociety()), pompeii = validateSociety(pompeiiSociety());
let clock = 1000, visits = 0;

/** A page with one waiting display frame at a time, in the look chosen in the menu. */
function page(t: Pick<TestContext, "onTestFinished">, look: string | null = "detailed") {
  const waiting: ((now: number) => void)[] = [], canvas = {}, media: { query: string; change: () => void }[] = [];
  vi.stubGlobal("navigator", { webdriver: true, maxTouchPoints: 5, hardwareConcurrency: 8, deviceMemory: 8 });
  vi.stubGlobal("location", { search: "" });
  vi.stubGlobal("devicePixelRatio", 2);
  vi.stubGlobal("localStorage", { getItem: (key: string) => key === "noopolis.look" ? look : null });
  vi.stubGlobal("requestAnimationFrame", (fn: (now: number) => void) => waiting.push(fn));
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, addEventListener(_: string, change: () => void, options: { signal?: AbortSignal } = {}) {
    const one = { query, change: () => { media.splice(media.indexOf(one), 1); change(); } };
    if (query.startsWith("(resolution")) media.push(one);
    options.signal?.addEventListener("abort", () => { if (media.includes(one)) media.splice(media.indexOf(one), 1); });
  } }));
  t.onTestFinished(() => { vi.unstubAllGlobals(); pinLook(null); pinQuality(null); });
  /** The first step of the opening every street world takes, then it is given up. */
  const open = (project: Society): void => {
    const element = { getContext: () => null, addEventListener() {}, removeEventListener() {} } as unknown as HTMLCanvasElement;
    const opening = prepareStreetOpening(element, {} as HTMLElement, (function* () { yield; throw new Error("not built here"); })(), project, {} as StreetUi);
    opening.next();
    opening.return(undefined as never);
  };
  const shown = (gap: number): void => { clock += gap; for (const fn of waiting.splice(0)) fn(clock); };
  const frames = (ms: number, gap: number): void => { for (const end = clock + ms; clock < end;) { noteFrame(clock); shown(gap); } };
  const detail = (): number => zoomDetail(canvas, 1);
  // Slow with everything, slow again as soon as it is tried once more: from then on that level stays shut.
  const lock = (): void => { frames(4000, 50); frames(9000, 16); frames(4000, 50); frames(60_000, 16); };
  open(visits++ % 2 ? pompeii : rome); // Each test begins in a city of its own.
  return { open, frames, shown, detail, lock, media, here: visits % 2 ? rome : pompeii, there: visits % 2 ? pompeii : rome };
}

test("the city that showed what the machine cannot hold keeps its level", t => {
  const { open, frames, detail, lock, here } = page(t);
  assert.equal(detail(), 2, "everything at first");
  lock();
  assert.equal(detail(), 0, "it gave way");
  const seen = new Set<number>();
  for (let i = 0; i < 40; i++) {
    frames(5000, 16);
    if (i % 4 === 0) open({ ...here, name: "Edited " + i }); // The same city worked out again, or shown a second time beside it.
    vi.stubGlobal("innerWidth", 1200 + i);
    seen.add(detail());
  }
  assert.deepEqual([...seen], [0], "never back and forth in this city");
});

test("another city has a fair first look", t => {
  const { open, frames, detail, lock, there } = page(t);
  lock();
  open(there);
  assert.equal(detail(), 2);
  assert.equal(zoomVertices(), 3_500_000);
  frames(4000, 50);
  assert.equal(detail(), 0, "it is measured like any city");
  frames(12_000, 16);
  assert.equal(detail(), 2, "and its first slow spell shuts nothing for good");
});

test("a late frame of the last view does not count for the next one", t => {
  const { open, frames, shown, detail, there } = page(t);
  frames(50 * 40, 50);
  noteFrame(clock);
  open(there);
  const from = clock;
  shown(1900);
  assert.equal(clock, from + 1900);
  noteFrame(clock); shown(1200); // One stall of its own, less than the time a city is judged by.
  assert.equal(detail(), 2);
});

test("a display of another density has a fair first look once, a paused view draws for it, and none after disposal", t => {
  const { frames, shown, detail, lock, media } = page(t), abort = new AbortController(), repaint = vi.fn();
  streetPixelRatio(repaint, abort.signal);
  lock();
  noteFrame(clock);
  vi.stubGlobal("devicePixelRatio", 1);
  media[0]?.change();
  assert.equal(repaint.mock.calls.length, 1, "one picture for the other display");
  shown(1900);
  assert.equal(detail(), 2);
  frames(4000, 50);
  assert.equal(detail(), 0);
  frames(5000, 16);
  assert.equal(detail(), 0, "the same display is no other one");
  assert.deepEqual(media.map(({ query }) => query), ["(resolution: 1dppx)"]);
  abort.abort();
  assert.equal(media.length, 0);
});

test("a look the page pinned, a chosen quality and a phone keep their own limits in the next city", t => {
  const { open, detail, lock, here, there } = page(t);
  lock();
  pinQuality("low");
  assert.equal(detail(), 2, "a chosen quality keeps the chosen look");
  open(there);
  assert.equal(zoomVertices(), 3_500_000);
  pinQuality(null);
  pinLook("pixel");
  open(here);
  assert.equal(detail(), 2);
  pinLook(null);
  vi.stubGlobal("localStorage", { getItem: () => null });
  vi.stubGlobal("innerWidth", 390);
  open(there);
  assert.deepEqual([detail(), strained(), zoomVertices()], [0, false, 1_500_000], "a phone starts at its own level, not above it");
  lock();
  assert.equal(strained(), true);
  open(here);
  assert.deepEqual([strained(), zoomVertices()], [false, 1_500_000]);
});

test("a late frame of the last display does not make the first gesture on this one softer", t => {
  const { shown } = page(t), abort = new AbortController(), ratio = streetPixelRatio(() => {}, abort.signal);
  t.onTestFinished(() => abort.abort());
  let x = 0;
  const move = (): number => ratio({ w: 800, h: 600, scale: 1, ox: x++, oy: 0, right: [1, 0, 0], down: [0, 1, 0], front: [0, 0, 1] });
  move();
  assert.equal(move(), 2);
  noteFrame(clock, takePicture()); // The full level there and the full level here have the same number.
  vi.stubGlobal("devicePixelRatio", 1.5);
  assert.equal(move(), 1.5);
  shown(1900);
  for (let i = 0; i < 30; i++) { noteFrame(clock, takePicture()); shown(16); assert.equal(move(), 1.5, `picture ${i}`); }
});
