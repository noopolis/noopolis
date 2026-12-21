import assert from "node:assert/strict";
import { test } from "vitest";
import { playsOnOpen, rememberRunning, startsRunning, startsSky, tourPace } from "./live-playback-hooks.ts";

test("a paused world stays paused when the viewer comes back from another view", () => {
  assert.equal(startsRunning("town", true), true, "a world opens playing");
  rememberRunning("town", false);
  assert.equal(startsRunning("town", true), false, "paused, it reopens paused");
  assert.equal(startsRunning("village", true), true, "another world is not affected");
  rememberRunning("town", true);
  assert.equal(startsRunning("town", true), true);
});

test("only a seek the viewer asked for, a restart or a step back starts the sky again", () => {
  assert.equal(startsSky({ tick: 40, sought: true }, 30, false), true);
  assert.equal(startsSky({ tick: 30, sought: true }, 30, true), false);
  assert.equal(startsSky({ tick: 31, sought: false }, 30, false), false);
  assert.equal(startsSky({ tick: 0 }, 30, true), true);
  assert.equal(startsSky({ tick: 28, sought: true }, 30, true), true);
});

test("an empty city opens paused and stays paused while its first people are added, until Play", () => {
  assert.equal(startsRunning("empty-town", playsOnOpen(0)), false);
  rememberRunning("empty-town", false);
  assert.equal(startsRunning("empty-town", playsOnOpen(3)), false, "adding a household does not start the clock");
  rememberRunning("empty-town", true);
  assert.equal(startsRunning("empty-town", playsOnOpen(3)), true);
  assert.equal(startsRunning("lived-in", playsOnOpen(63)), true, "a city with people plays as it opens");
});

test("a city tour's pace holds the clock while it plays, and its end hands the viewer's speed back", () => {
  const pace = (detail: unknown): number | undefined => tourPace(new CustomEvent("noopolis:tour-pace", { detail }));
  assert.equal(pace({ speed: 10 }), 10);
  assert.equal(pace({ speed: null }), undefined, "a stopped tour asks for no pace");
  assert.equal(pace({ speed: 0 }), undefined, "the tour never stops the clock");
  assert.equal(pace(null), undefined);
});
