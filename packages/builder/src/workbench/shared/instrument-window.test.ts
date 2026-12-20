import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { PlaceReadingStore, placeAsOf, type ReadingAgent } from "./instrument-readings.ts";
import type { ReadingVitals } from "./instrument-vitals.ts";

const vit: Record<string, ReadingVitals> = { a: { mood: 60, energy: 20, hunger: 30 }, b: { mood: 40, energy: 80, hunger: 50 }, c: { mood: 50, energy: 50, hunger: 10 }, d: { mood: 70, energy: 90, hunger: 0 } };
const agents: ReadingAgent[] = Object.keys(vit).map((id) => ({ id, place: "home", moving: false }));
const frame = (tick: number) => ({ tick, time: "", agents, vitals: vit, tickMinutes: 10 });
const run = (to: number, store = new PlaceReadingStore(), from = 0): PlaceReadingStore => { for (let t = from; t <= to; t++) store.ingest(frame(t)); return store; };

describe("the 24 hour window in a replay and across a reload", () => {
  test("a replay at tick 1 counts only the readings made by tick 1, never the live window ahead of it", () => {
    const live = run(16);
    const home = live.of("home")!;
    assert.equal(home.window.stats(live.minute!)?.samples, 17 * 4, "live holds every tick so far");
    const past = placeAsOf(home, 1)!;
    assert.equal(past.window.stats(0)?.samples, 8, "ticks 0 and 1, four residents each");
    assert.equal(past.window.distinct(0).size, 4);
    assert.equal(past.mood.at(-1)?.tick, 1, "the mood series is cut too");
    assert.equal(past.visits, home.visitSeries.find((r) => r.tick === 1)?.value);
    assert.equal(placeAsOf(home, undefined), home, "no cursor is the live run");
  });
  test("the 24 hours of a replay end at its own last reading, and a replay older than the page kept reads none, never a short window", () => {
    const early = run(160);
    assert.equal(placeAsOf(early.of("home"), 20)!.window.stats(0), null, "ticks 0 to 16 were dropped as old by tick 160, so a replay at tick 20 has lost part of its day");
    assert.equal(placeAsOf(early.of("home"), 150)!.window.stats(0), null, "ticks 7 to 16 of its day were dropped too");
    const same = run(150);
    assert.equal(placeAsOf(same.of("home"), 150)!.window.stats(0)?.samples, 144 * 4, "144 ten minute ticks make 24 hours");
  });
  test("a reopened page takes back the window up to its saved moment and counts on as the first page did", () => {
    const first = run(52);
    const saved = JSON.parse(JSON.stringify(first.exportWindows())) as NonNullable<ReturnType<PlaceReadingStore["exportWindows"]>>;
    const reopened = new PlaceReadingStore();
    reopened.importWindows(saved, 52);
    reopened.ingest(frame(52));
    const a = first.of("home")!.window, b = reopened.of("home")!.window;
    assert.equal(a.stats(first.minute!)?.samples, 53 * 4);
    assert.equal(b.stats(reopened.minute!)?.samples, 53 * 4, "212 readings, not four");
    assert.equal(b.distinct(reopened.minute!).size, 4);
    assert.equal(b.distinctLow(30, reopened.minute!).size, a.distinctLow(30, first.minute!).size);
    const behind = new PlaceReadingStore();
    behind.importWindows(saved, 10);
    behind.ingest(frame(10));
    assert.equal(behind.of("home")!.window.stats(behind.minute!)?.samples, 11 * 4, "readings after the saved moment are dropped, never kept");
    const into = new PlaceReadingStore();
    into.ingest(frame(0));
    into.importWindows(saved, 52);
    assert.equal(into.of("home")!.window.stats(0)?.samples, 4, "a store that has read a frame refuses saved windows");
  });

  describe("visitors by tick", () => {
    // a and b start at home; a goes to the shop at tick 1, back at 2, b goes at 3, a again at 4.
    const route: [string, string][][] = [[["a", "home"], ["b", "home"]], [["a", "shop"], ["b", "home"]], [["a", "home"], ["b", "home"]], [["a", "home"], ["b", "shop"]], [["a", "shop"], ["b", "shop"]]];
    const walk = (tick: number) => ({ tick, time: "", agents: route[tick]!.map(([id, place]): ReadingAgent => ({ id, place, moving: false })), tickMinutes: 10 });
    const play = (to: number, store = new PlaceReadingStore()): PlaceReadingStore => { for (let t = 0; t <= to; t++) store.ingest(walk(t)); return store; };
    const seen = (store: PlaceReadingStore, tick?: number) => { const p = placeAsOf(store.of("shop"), tick); return [p?.visits ?? 0, p?.people.size ?? 0]; };

    test("a replay counts the visits and the distinct visitors up to its tick, a repeat visit adds a visit and no visitor", () => {
      const live = play(4);
      assert.deepEqual(seen(live), [3, 2], "three arrivals, two people, live");
      assert.deepEqual(seen(live, 0), [0, 0]);
      assert.deepEqual(seen(live, 2), [1, 1], "only a had come by tick 2");
      assert.deepEqual(seen(live, 3), [2, 2]);
      assert.deepEqual(seen(live, 4), [3, 2], "a came a second time: a visit, not a visitor");
      assert.deepEqual(seen(live, undefined), [3, 2], "back to live shows everything again");
    });
    test("a reopened page keeps who came and when, a replay on it is cut the same way, and a reset forgets them", () => {
      const first = play(4);
      const saved = JSON.parse(JSON.stringify(first.exportWindows())) as NonNullable<ReturnType<PlaceReadingStore["exportWindows"]>>;
      const reopened = new PlaceReadingStore();
      reopened.importWindows(saved, 4);
      reopened.ingest(walk(4));
      assert.deepEqual(seen(reopened), [3, 2], "the same after reopening");
      assert.deepEqual(seen(reopened, 2), [1, 1], "and a replay on the reopened page is cut at its tick");
      const earlier = new PlaceReadingStore();
      earlier.importWindows(saved, 2);
      earlier.ingest(walk(2));
      assert.deepEqual(seen(earlier), [1, 1], "reopened at tick 2: what happened after is not kept");
      first.ingest(walk(0));
      assert.equal(first.resets, 1);
      assert.deepEqual(seen(first), [0, 0], "the clock went back: a new run starts empty");
    });
  });

  describe("what a reopened page did not keep", () => {
    const saveAt = (tick: number) => JSON.parse(JSON.stringify(run(tick).exportWindows())) as NonNullable<ReturnType<PlaceReadingStore["exportWindows"]>>;
    const stats = (store: PlaceReadingStore) => store.of("home")?.window.stats(store.minute!) ?? null;

    test("the saved moment's own readings show on a replay after reload, and a window that lost nothing is not partial", () => {
      const saved = saveAt(51);
      const reopened = new PlaceReadingStore();
      reopened.importWindows(saved, 51);
      const past = placeAsOf(reopened.of("home"), 51)!;
      assert.equal(past.mood.at(-1)?.tick, 51, "the mood reading made at the saved tick is back, not 'No readings yet'");
      assert.equal(past.window.stats(0)?.samples, 52 * 4);
      assert.equal(past.window.stats(0)?.partial, false);
    });
    test("history that was already older than a day at the reopened moment is not brought back as current", () => {
      const saved = saveAt(5);
      const reopened = new PlaceReadingStore();
      reopened.importWindows(saved, 150);
      assert.equal(reopened.of("home")?.window.stats(1500) ?? null, null, "tick 0 to 5 are older than 24 hours at tick 150: none are current");
      reopened.ingest(frame(150));
      const now = stats(reopened)!;
      assert.equal(now.samples, 4, "only the reading just made, not eight from the expired history");
      assert.equal(now.partial, true, "and the unread stretch is named, not hidden");
    });
    test("a replay older than what the saved page kept reads none after reload too, never a short window", () => {
      const saved = saveAt(160);
      const reopened = new PlaceReadingStore();
      reopened.importWindows(saved, 160);
      reopened.ingest(frame(160));
      assert.equal(placeAsOf(reopened.of("home"), 20)!.window.stats(0), null, "ticks 0 to 16 had left the window before the save");
      assert.equal(placeAsOf(reopened.of("home"), 160)!.window.stats(0)?.samples, 144 * 4);
    });
    test("a gap in the readings stays flagged through every later reload, until the day passes it, and a reset clears it", () => {
      const first = new PlaceReadingStore();
      first.ingest(frame(0));
      const stale = JSON.parse(JSON.stringify(first.exportWindows())) as NonNullable<ReturnType<PlaceReadingStore["exportWindows"]>>;
      // The page ran on to tick 16 but its saves failed. The next page reopens at 16 from the stale save.
      const second = new PlaceReadingStore();
      second.importWindows(stale, 16);
      second.ingest(frame(16));
      assert.equal(stats(second)?.partial, true, "first reload: ticks 1 to 15 were never read");
      const saved = JSON.parse(JSON.stringify(second.exportWindows())) as NonNullable<ReturnType<PlaceReadingStore["exportWindows"]>>;
      assert.equal(saved.lastTick, 16, "this time the save worked, and now looks complete");
      const third = new PlaceReadingStore();
      third.importWindows(saved, 16);
      third.ingest(frame(16));
      assert.equal(stats(third)?.partial, true, "second reload: still flagged, the save remembers the gap");
      const later = new PlaceReadingStore();
      later.importWindows(saved, 16);
      for (let t = 16; t <= 16 + 150; t++) later.ingest(frame(t));
      assert.equal(stats(later)?.partial, false, "a day later the gap has left the window");
      later.ingest(frame(0));
      assert.equal(later.resets, 1);
      assert.equal(stats(later)?.partial, false, "a reset starts a new run with nothing missing");
    });
    test("a place made by restored reports before the first frame still knows where this page began", () => {
      // 10 minute ticks from 18:00: tick 12 is 20:00, when each resident files a report.
      const clock = (t: number): string => { const m = (18 * 60 + t * 10) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
      const timed = (t: number) => ({ ...frame(t), time: clock(t) });
      const first = new PlaceReadingStore();
      for (let t = 10; t <= 14; t++) first.ingest(timed(t));
      const reports = first.exportReports()!;
      const reopened = new PlaceReadingStore();
      reopened.importReports(reports);
      reopened.ingest(timed(14));
      assert.equal(stats(reopened)?.partial, true, "no windows were saved, so the day is partial");
    });
    test("when nothing was saved the window says it is partial instead of passing eight readings off as a day", () => {
      const lost = new PlaceReadingStore();
      lost.ingest(frame(51));
      lost.ingest(frame(52));
      const now = stats(lost)!;
      assert.deepEqual([now.samples, now.partial], [8, true]);
      assert.equal(stats(run(52))?.partial, false, "a page that read the run from tick 0 has the whole window");
    });
  });

  describe("which ticks of the rolling window were never read", () => {
    const at = (tick: number, place = "home") => ({ tick, time: "", agents: ["a", "b"].map((id): ReadingAgent => ({ id, place, moving: false })), vitals: { a: vit.a!, b: vit.b! }, tickMinutes: 10 });
    const keep = (store: PlaceReadingStore) => JSON.parse(JSON.stringify(store.exportWindows())) as NonNullable<ReturnType<PlaceReadingStore["exportWindows"]>>;
    const reopen = (saved: ReturnType<typeof keep> | undefined, tick: number, place = "home") => {
      const store = new PlaceReadingStore();
      if (saved) store.importWindows(saved, tick);
      store.ingest(at(tick, place));
      return store;
    };
    const partial = (store: PlaceReadingStore, place = "home", tick?: number) => (tick === undefined ? store.of(place)?.window.stats(store.minute!) : placeAsOf(store.of(place), tick)?.window.stats(0))?.partial;
    const gap = (to: number) => { const first = new PlaceReadingStore(); for (let t = 0; t <= 5; t++) first.ingest(at(t)); return reopen(keep(first), to); };

    test("a replay before the gap is whole, a reload with no gap is whole, and the warning ends the tick the gap leaves the window", () => {
      const second = gap(16);
      assert.equal(partial(second), true, "ticks 6 to 15 were never read");
      assert.equal(partial(second, "home", 4), false, "a replay ending at tick 4 has nothing missing");
      assert.equal(partial(second, "home", 6), true, "a window ending at tick 6 holds the first missing tick");
      const adjacent = new PlaceReadingStore();
      for (let t = 0; t <= 5; t++) adjacent.ingest(at(t));
      assert.equal(partial(reopen(keep(adjacent), 6)), false, "reloaded at the very next tick: nothing was missed");
      assert.equal(partial(reopen(keep(adjacent), 5)), false, "reloaded at the saved tick");
      const third = reopen(keep(second), 16);
      for (let t = 17; t <= 158; t++) third.ingest(at(t));
      assert.equal(partial(third), true, "tick 15 is still inside the 24 hours ending at tick 158");
      third.ingest(at(159));
      assert.equal(partial(third), false, "and at tick 159 it is not");
    });
    test("a place that was not in the stale save is flagged too, because the missing ticks belong to the run", () => {
      const first = new PlaceReadingStore();
      for (let t = 0; t <= 5; t++) first.ingest(at(t));
      assert.equal(partial(reopen(keep(first), 16, "shop"), "shop"), true);
    });
    test("two separate gaps are both kept through repeated reloads, missing storage adds its own, and a reset forgets them all", () => {
      const first = new PlaceReadingStore();
      for (let t = 0; t <= 5; t++) first.ingest(at(t));
      const second = reopen(keep(first), 16);
      for (let t = 17; t <= 20; t++) second.ingest(at(t));
      const third = reopen(keep(second), 40);
      assert.deepEqual(third.unread.intervals, [[6, 15], [21, 39]], "the first gap and a second, apart");
      const fourth = reopen(keep(third), 40);
      assert.deepEqual(fourth.unread.intervals, [[6, 15], [21, 39]], "a reload with no new gap changes nothing");
      const lost = reopen(undefined, 60);
      assert.deepEqual(lost.unread.intervals, [[0, 59]], "no saved readings at all: every earlier tick is unread");
      assert.equal(partial(lost), true);
      fourth.ingest(at(0));
      assert.equal(fourth.resets, 1);
      assert.deepEqual(fourth.unread.intervals, [], "a reset starts a run with nothing missing");
      assert.equal(partial(fourth), false);
    });
  });

  describe("exact edges, skipped ticks and older saves", () => {
    const frameAt = (tick: number, seconds: number, place = "home") => ({ tick, time: "", agents: ["a", "b"].map((id): ReadingAgent => ({ id, place, moving: false })), vitals: { a: vit.a!, b: vit.b! }, tickMinutes: seconds / 60 });
    const keep = (store: PlaceReadingStore) => JSON.parse(JSON.stringify(store.exportWindows())) as NonNullable<ReturnType<PlaceReadingStore["exportWindows"]>>;
    const flag = (store: PlaceReadingStore, tick: number): boolean | undefined => placeAsOf(store.of("home"), tick)?.window.stats(0)?.partial;

    test("the warning leaves on the tick the sample count says the gap left, for 5 s, 20 s, 5 min and 10 min ticks", () => {
      for (const seconds of [5, 20, 300, 600]) {
        const day = 86_400 / seconds, gapEnd = 14;
        const store = new PlaceReadingStore();
        store.ingest(frameAt(0, seconds));
        // A gap tick is inside the window ending at `end` when (end - tick) * seconds < 86,400, which an integer oracle counts directly.
        const ends = [gapEnd + day - 2, gapEnd + day - 1, gapEnd + day, gapEnd + day + 1];
        // The page reads on tick by tick; at each end tick its live window is compared with an integer oracle.
        const live = new PlaceReadingStore();
        live.importWindows(keep(store), gapEnd + 1);
        for (let t = gapEnd + 1; t <= ends.at(-1)!; t++) {
          live.ingest(frameAt(t, seconds));
          if (!ends.includes(t)) continue;
          const oracle = Array.from({ length: gapEnd }, (_, i) => i + 1).some((missing) => (t - missing) * seconds < 86_400);
          assert.equal(live.of("home")?.window.stats(live.minute!)?.partial, oracle, `${seconds} s ticks, window ending at tick ${t}`);
        }
      }
    });
    test("frames at ticks 0, 1 and 4 leave 2 and 3 unread, through a reload and a replay; a repeated tick leaves nothing", () => {
      const store = new PlaceReadingStore();
      for (const t of [0, 1, 4]) store.ingest(frameAt(t, 600));
      assert.deepEqual(store.unread.intervals, [[2, 3]]);
      store.ingest(frameAt(4, 600));
      assert.deepEqual(store.unread.intervals, [[2, 3]], "the same tick again is a repeat, not a gap");
      const reopened = new PlaceReadingStore();
      reopened.importWindows(keep(store), 4);
      reopened.ingest(frameAt(4, 600));
      assert.deepEqual(reopened.unread.intervals, [[2, 3]], "kept through the reload");
      assert.equal(flag(reopened, 4), true);
      assert.equal(flag(reopened, 1), false, "a replay that ends before the skipped ticks has none missing");
      assert.equal(flag(reopened, 3), true);
    });
    test("a save from before the unread list keeps the history it knew was missing, and importing it again changes nothing", () => {
      const legacy = JSON.parse(`{"tickMinutes":10,"lastTick":16,"firstTick":10,"places":{"home":{"people":["a","b"],"resolution":1,"entries":[{"tick":10,"minute":100,"n":2,"mood":0,"ids":[0,1],"low":[[],[],[0,1]]},{"tick":11,"minute":110,"n":2,"mood":0,"ids":[0,1],"low":[[],[],[0,1]]},{"tick":12,"minute":120,"n":2,"mood":0,"ids":[0,1],"low":[[],[],[0,1]]},{"tick":13,"minute":130,"n":2,"mood":0,"ids":[0,1],"low":[[],[],[0,1]]},{"tick":14,"minute":140,"n":2,"mood":0,"ids":[0,1],"low":[[],[],[0,1]]},{"tick":15,"minute":150,"n":2,"mood":0,"ids":[0,1],"low":[[],[],[0,1]]},{"tick":16,"minute":160,"n":2,"mood":0,"ids":[0,1],"low":[[],[],[0,1]]}],"dropped":null,"unreadEnd":null}},"visits":{}}`) as NonNullable<ReturnType<PlaceReadingStore["exportWindows"]>>;
      assert.equal(legacy.unread, undefined, "the old save has no unread list");
      const once = new PlaceReadingStore();
      once.importWindows(legacy, 16);
      once.ingest(frameAt(16, 600));
      assert.deepEqual(once.unread.intervals, [[0, 9]], "ticks 0 to 9 came before the page that wrote it began reading");
      assert.equal(flag(once, 16), true);
      const again = new PlaceReadingStore();
      again.importWindows(legacy, 16);
      again.importWindows(legacy, 16);
      again.ingest(frameAt(16, 600));
      assert.deepEqual(again.unread.intervals, [[0, 9]], "a second import of the same save adds nothing");
      const saved = keep(once);
      assert.deepEqual(saved.unread, [[0, 9]], "and the save made now carries the list itself");
      for (let t = 17; t <= 160; t++) once.ingest(frameAt(t, 600));
      assert.equal(flag(once, 160), false, "tick 9 left the 24 hours ending at tick 160");
      once.ingest(frameAt(0, 600));
      assert.deepEqual(once.unread.intervals, [], "a reset forgets it");
    });
  });
});
