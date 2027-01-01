// What the two at home do on their sofa changes at 22:25 (she shows him something on her phone) and at 22:33 (he goes on
// with his game). Both stay seated, so they have to move from one to the other, by the clock of the household alone.
import assert from "node:assert/strict";
import { afterAll, beforeAll, test, vi } from "vitest";
import { BROWSER, coupleEvening, session, type Seen } from "./couple-evening-test-support.ts";
import { restTagOf } from "../../../shared/layout/index.ts";
import { everyJoint } from "../../../shared/three/flat-sit-test-support.ts";
import { seatShift } from "./street-seat-shift.ts";

const JOKE = 22 * 60 + 25, GAME = 22 * 60 + 33;
let evening: Awaited<ReturnType<typeof coupleEvening>>;
beforeAll(async () => {
  for (const [name, thing] of Object.entries(BROWSER)) vi.stubGlobal(name, thing);
  const pane = { dataset: {}, closest: () => null, querySelector: () => null, append() {} };
  evening = await coupleEvening({ parentElement: pane, dataset: {}, getContext: () => null } as unknown as HTMLCanvasElement);
}, 60_000);
afterAll(() => { vi.unstubAllGlobals(); });

/** The farthest any joint of who sits goes from one picture to the next, metres. */
const farthest = (before: readonly Seen[], now: readonly Seen[]): { far: number; who: string } => {
  let most = { far: 0, who: "" };
  for (const one of now) {
    const from = before.find((b) => b.id === one.id), were = from && everyJoint(from);
    for (const [name, p] of everyJoint(one)) {
      const far = were?.get(name)?.distanceTo(p) ?? 0;
      if (far > most.far) most = { far, who: `${one.id} ${name}` };
    }
  }
  return most;
};

test("nobody jumps when what they do on the sofa changes, however the pictures fall", async () => {
  // Pictures a second, how much their gaps vary, and how fast the session runs.
  for (const [rate, vary, speed, daylight] of [[60, 0, 1, true], [60, 0, 1, false], [24, .6, 1, true], [120, .3, .5, true], [60, .2, 4, true], [60, 0, 60, true]] as const) {
    const { at } = session(evening.agents, { speed, daylight });
    for (const change of [JOKE, GAME]) {
      const minutes = speed / 60, page = await evening.visit(at(change - 2 * minutes)), acts = new Set<string>();
      let before = await page.see(at(change - 2 * minutes)), seconds = -2, n = 0;
      while (seconds < 7) {
        const gap = (1 + vary * Math.sin(++n * 2.399)) / rate;
        const now = await page.see(at(change + (seconds += gap) * minutes));
        // Sixty times as fast as life she is still on her way to the sofa when the joke is due.
        assert.ok(before && now && now.length > (speed > 30 && change === JOKE ? 0 : 1), `both sit at ${seconds.toFixed(2)} s`);
        const { far, who } = farthest(before, now);
        // Nobody on a sofa moves a joint faster than 1.5 metres a second.
        assert.ok(far < 1.5 * gap + .001, `${who} goes ${(far * 1000).toFixed(0)} mm in one picture ${seconds.toFixed(2)} s after ${change} (${rate} a second, ${speed}x, ${daylight ? "with" : "no"} daylight)`);
        for (const one of now) acts.add(`${one.id} ${one.act}`);
        before = now;
      }
      assert.deepEqual([...acts].sort(), ["julian game", "julian laugh", "mara meme", "mara scroll"], "both acts were played");
      page.close();
    }
  }
}, 60_000);

/** All that is drawn of the two: every bone, what they hold and where it is. */
const drawn = (two: readonly Seen[] | undefined): object => { assert.equal(two?.length, 2); return two.map(({ id, act, data, draw }) => ({ id, act, data: [...data], prop: draw.prop, lounge: draw.lounge })); };

test("a minute has one pose: played, opened cold, sought from either side, paused, and whoever watched what before", async () => {
  for (const speed of [1, 60]) for (const daylight of [true, false]) {
    const { at } = session(evening.agents, { speed, daylight }), minutes = speed / 60, played = await evening.visit(at(JOKE - minutes)), watched = await evening.visit(at(GAME - minutes));
    for (const change of speed > 30 ? [GAME] : [JOKE, GAME]) for (const seconds of [.4, 1.1, 1.7, 2.6]) {
      const now = at(change + seconds * minutes), cold = await evening.visit(now), pose = drawn(await cold.see(now)), page = change === JOKE ? played : watched;
      for (let s = seconds - 1; s < seconds; s += 1 / 24) await page.see(at(change + s * minutes));
      assert.deepEqual(drawn(await page.see(now)), pose, `played to ${seconds} s after ${change}`);
      for (let i = 0; i < 3; i++) assert.deepEqual(drawn(await page.see(now)), pose, `paused ${seconds} s after ${change}`);
      for (const from of [change - 3, change + 6, change + (seconds + .5) * minutes, 1200]) {
        await cold.see(at(from));
        assert.deepEqual(drawn(await cold.see(now)), pose, `${seconds} s after ${change}, sought from ${from}`);
      }
      cold.close();
    }
    played.close(); watched.close();
  }
}, 60_000);

test("before a change and after its way both sit still as they always did, also right at a step of the clock", async () => {
  const { at, step } = session(evening.agents), page = await evening.visit(at(JOKE - 1)), second = 1 / 60;
  for (const minute of [20 * 60, JOKE - 1, JOKE - .01 * second, JOKE + 3.3 * second, JOKE + 4, GAME - .01 * second, GAME + 3.3 * second, GAME + 5])
    for (const { id, act, draw } of (await page.see(at(minute)))!) {
      const joke = act === "laugh" || act === "meme";
      assert.equal(draw.lounge?.shared, joke ? 1 : 0, `${id} at ${minute}`);
      assert.equal(draw.lounge?.away, id === "mara" ? undefined : joke ? 1 : 0, `${id} at ${minute}`);
    }
  for (const change of [JOKE, GAME]) {
    const [before, on, after] = [await page.see(at(change - .02 * second)), await page.see(step((change - 420) * 12)), await page.see(at(change + .02 * second))];
    for (const [a, b] of [[before, on], [on, after]] as const) assert.ok(farthest(a!, b!).far < .001, `${farthest(a!, b!).who} at the step of ${change}`);
  }
  page.close();
}, 60_000);

test("only who stayed on the same seat is on the way, and only from the one to the other", () => {
  type Spots = Parameters<typeof seatShift>[1];
  const seat = [1, 2, 3], pose = (act: string, more = {}) => ({ id: "a", at: seat, posture: "seated", moving: false, rest: { kind: "sofa", act }, ...more }) as never;
  const from = (act: string | undefined, at = seat, change = 100): Spots => (minute) => ({ at: minute < change ? at : seat, rest: { kind: "sofa", act: minute < change ? act : "laugh" } }) as never;
  const frame = (minute: number, more = {}) => ({ tick: 10, renderTick: 10, tickSeconds: 60, playbackSecondsPerTick: 60, localMinute: minute, ...more }) as never;
  const done = (shifted: ReturnType<typeof seatShift>): number | undefined => restTagOf(shifted.rest)?.shift?.done;
  assert.ok(Math.abs(done(seatShift(pose("laugh"), from("game"), frame(100.02)))! - .375) < 1e-9);
  assert.equal(done(seatShift(pose("laugh"), from("game"), frame(100.06))), undefined, "over");
  assert.equal(done(seatShift(pose("laugh"), from("read"), frame(100.02))), undefined, "from something else");
  assert.equal(done(seatShift(pose("laugh"), from("game", [1, 2, 4]), frame(100.02))), undefined, "from another seat");
  assert.equal(done(seatShift(pose("laugh", { moving: true }), from("game"), frame(100.02))), undefined, "on their feet");
  assert.ok(done(seatShift(pose("laugh", { sit: { settled: .5 } }), from("game"), frame(100.02))), "still sitting down");
  assert.equal(done(seatShift(pose("read"), from("game"), frame(100.02))), undefined, "what has no way");
  // Without daylight the minute is that of the next step, and the picture is still before it.
  assert.equal(done(seatShift(pose("laugh"), from("game"), frame(100, { renderTick: 9.98 }))), 0);
  // A speed change must not survive a trip to a different act and back.
  const seen = new Map(), slow = frame(100.02), fast = frame(100.02, { playbackSecondsPerTick: 1 });
  const shifted = (f: typeof slow) => done(seatShift(pose("laugh"), from("game"), f, seen));
  assert.equal(shifted(slow), shifted(fast));
  seatShift(pose("read"), from("game"), frame(120), seen);
  assert.equal(shifted(fast), done(seatShift(pose("laugh"), from("game"), fast)));
  // Around midnight; and played fast, where it lasts at most four minutes.
  const night: Spots = (minute) => ({ at: seat, rest: { kind: "sofa", act: minute > 1000 ? "game" : "laugh" } }) as never;
  assert.ok(Math.abs(done(seatShift(pose("laugh"), night, frame(2, { playbackSecondsPerTick: .1 })))! - .5) < 1e-9);
});

test("changing speed preserves the controller's progress, even while paused", async () => {
  for (const change of [JOKE, GAME]) for (const seconds of [1.6, 10, 60]) for (const [from, to] of [[1, 60], [60, 1], [1, 300]] as const) {
    const minute = change + seconds / 60;
    const at = (speed: number, elapsed = 0) => session(evening.agents, { speed }).at(minute + elapsed * speed / 60);
    const page = await evening.visit(at(from));
    const progress = async (speed: number, elapsed = 0) => (await page.see(at(speed, elapsed)))?.find(p => p.id === "julian")?.draw.lounge?.away;
    const old = await progress(from);
    assert.ok(old !== undefined);
    assert.equal(await progress(to), old);
    assert.equal(await progress(to), old);
    const moved = await progress(to, .05);
    assert.ok(moved !== undefined && Math.abs(moved - old) < .07);
    page.close();
  }
}, 60_000);
