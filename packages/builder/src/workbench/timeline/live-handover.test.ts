import assert from "node:assert/strict";
import { test } from "vitest";
import { chaseMove, chaseTarget, legAim, ownTickRules } from "./live-handover.ts";

test("the clock steps its own world until the session catching up waits at its next tick, then takes it", () => {
  assert.equal(chaseMove(100, null), "step", "still catching up: the clock does not wait");
  assert.equal(chaseMove(100, 140), "step", "caught up ahead: the clock plays on to the tick before");
  assert.equal(chaseMove(139, 140), "take");
  assert.equal(chaseMove(140, 140), "behind", "the clock got there first: send it further ahead");
  assert.equal(chaseTarget(500, false), 500, "a paused clock is caught up where it stands");
  assert.equal(chaseTarget(500, true), 501);
  // The clock played 56 ticks while it stepped 1,410: a little ahead of where it now stands.
  assert.equal(chaseTarget(1466, true, 56 / 1410, 56), 1466 + 1 + 5);
});

// A playing clock at one tick per frame, and a session catching up `speed` ticks per frame from the start: the clock
// never waits, and the session takes over on the very tick after the clock's last one.
function play(speed: number, edit: number): { frames: number; ticks: number[]; took: number } {
  let live = edit, ready: number | null = null, at = 0, target = chaseTarget(live, true), legFrom = 0, legClock = live, frames = 0;
  const ticks = [live];
  for (;;) {
    frames++;
    if (ready === null) {
      at = Math.min(target, at + speed);
      if (at === target) {
        if (at <= live) {
          const pace = (live - legClock) / Math.max(1, at - legFrom);
          legFrom = at; legClock = live;
          target = chaseTarget(live, true, pace, live - at);
        } else ready = at;
      }
    }
    const move = chaseMove(live, ready);
    if (move === "take") return { frames, ticks: [...ticks, ready ?? -1], took: ready ?? -1 };
    live++;
    ticks.push(live);
    assert.ok(frames < 10_000, "the session catches up");
  }
}

test("a session catching up behind a playing clock takes over with no tick skipped or repeated", () => {
  for (const [speed, edit] of [[100, 1410], [25, 5000], [3, 300], [2, 40]] as const) {
    const { ticks, took } = play(speed, edit);
    assert.ok(took > edit);
    assert.deepEqual(ticks, Array.from({ length: ticks.length }, (_, n) => edit + n), "one tick per frame, never a stall");
  }
});

test("a slow opening cannot send the crowd hundreds of ticks into the future", () => {
  // At 60x the clock can advance 15 ticks while the worker opens and replays its first 12.
  const live = 26, behind = live - 12;
  assert.ok(chaseTarget(live, true, 15 / 12, behind) <= live + 1 + 2 * behind);
  assert.equal(chaseTarget(live, false, 15 / 12, behind), live);
});

test("the frame a catch-up takes over with keeps only the rules fired on its own tick", () => {
  // A coarse chunk from tick 128 to 156 fired a weather receipt at tick 140 (sim second 2100); the clock showed it then.
  const events = [
    { kind: "rule.fired", sim_time: 2100, actor: "link_w1_t140" },
    { kind: "rule.fired", sim_time: 2340, actor: "link_w1_local_stopped_r155" },
    { kind: "transmission.delivered", sim_time: 2000 },
  ];
  assert.deepEqual(ownTickRules({ type: "frame", simTime: 2340, events }).events, events.slice(1));
  assert.deepEqual(ownTickRules({ type: "frame", events }).events, events, "no clock time: kept as sent");
});

test("a jump of the clock while the crowd catches up aims the next leg where it landed, not days ahead", () => {
  // Berlin: the clock jumps 7,378 ticks to 19:30 after two steps of play, while the crowd replayed two ticks.
  const [pace, distance] = legAim(7378, 2, 2, 7378);
  assert.equal(chaseTarget(7380, true, pace, distance), 7381);
  // Played, not jumped: the lead follows the measured pace as before.
  assert.deepEqual(legAim(30, 30, 7378, 30), [30 / 7378, 30]);
});
