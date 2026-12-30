import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../simulation/cities/index.ts";
import { playedRate, playingClock, playsOnOpen, prepareWorldSessionInput, rememberRunning, startsRunning, startsSky, tourPace } from "./live-playback-hooks.ts";
import { checkpointSource, savedCrowdStart, type SessionCheckpoint } from "./session-resume.ts";
import { TimelineHistory } from "./timeline-history.ts";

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

test("the clock's pace is the one it plays at, not the one it was asked for", () => {
  const play = (from: number, ticks: number, ms: number) => {
    let clock = playingClock({ tick: from, at: 0, running: false }, from, true, 2000);
    for (let n = 1; n <= ticks; n++) clock = playingClock(clock, from + n, true, 2000 + n * ms);
    return clock;
  };
  assert.equal(playedRate(play(0, 2, 330), .004), .004, "too early to tell");
  assert.ok(playedRate(play(0, 10, 330), .004) < .0031, "a busy computer steps later");
  assert.equal(playedRate(play(0, 10, 200), .004), .004);
  const jumped = playingClock(play(0, 10, 330), 400, true, 6000);
  assert.equal(playedRate(jumped, .004), .004, "a jump says nothing about the pace");
  assert.equal(playedRate(playingClock(play(0, 10, 330), 10, false, 6000), .004), .004, "nor does a pause");
});

test("prepareWorldSessionInput wires legacy compile and persists migrated input for an old Amsterdam save", { timeout: 180_000 }, async () => {
  const LEGACY_SOURCE = "e55b8c0fb14c836746ba2e2a7cd8f7b48391c41e0bfd84f9ba0c0597071479c4";
  const project = validateSociety(amsterdamSociety());
  const saved: SessionCheckpoint = {
    source: LEGACY_SOURCE,
    recording: "legacy-hook-run",
    tick: 2,
    edits: [],
    loop: 0,
    log: [],
    laws: [],
    timeline: new TimelineHistory().snapshot(),
  };
  let savedStamp: string | undefined;
  let savedKey: string | undefined;
  const prepared = await prepareWorldSessionInput(
    project,
    saved,
    undefined,
    () => savedCrowdStart(saved),
    {
      readStored: async () => undefined,
      findCached: async () => null,
      saveInput: async (_id, _world, next, source) => {
        savedStamp = await source;
        savedKey = next.key;
      },
    },
  );
  assert.equal(await checkpointSource(prepared.key), LEGACY_SOURCE, "hook wiring must recover the exact legacy Amsterdam source");
  assert.equal(savedStamp, LEGACY_SOURCE, "hook wiring must persist the migrated legacy input");
  assert.equal(savedKey, prepared.key);
});
