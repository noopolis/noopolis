// The sharpness of a moving view on measured frames: one tour through Rome on a laptop (M5 Pro, 1512 x 926 at 2x, 60 Hz),
// played again with a clock of its own. A letter is one picture, the display frames until the next one was ready (base 36).
import assert from "node:assert/strict";
import { test } from "vitest";
import { MotionLevel, WIDE } from "./motion-level.ts";

const FRAME = 1000 / 60, AREA = 1512 * 926;
/** Frames of the full sharpness, and of one sample for each CSS pixel, in that part of the tour. */
const FAR = { sharp: "222111112122232121222211212131222231222232113211121232112222223222211121222222122222231211", soft: "11222212111111111111111111111111111111111121211111111111111111111112121111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111" };
const NEARER = { sharp: "1122112211121111121111111111111111111211112112111112112112112111211111211111211111211111211111211121111211112111211121121121112112111211121111112111111112111111121112111211211121121121112111211121111211112111121111211111", soft: "112111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111" };
const NEAR = { sharp: "11112111111121111111111111111111111111111111111211111111121111111112111111111211111111111111211111111111111111111111111111111121111111111211111121111112111111111111111111111111111111121111111111111111112111111111211111111211111111211111111211111111111", soft: "1121111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111" };
/** Here a tile was uploaded: 167 and 83 milliseconds, once. */
const UPLOAD = { ...NEARER, sharp: "12111111211111112111111112a115111111113111111111121111111111111111111121111111111112111111111121111111121113111111121111" };
/** The whole city once its draws were lighter: two dragged tours. A quarter to a third of the sharp frames are late. */
const LIGHTER = { ...FAR, sharp: "111112222211111111111111211121211212112221111111211211212112212111111111112112112121121111111111111121121211212111111111111112112121121121121111111111112121121121212111111121211211212112111111121121121121121213" + "1111112111111212212221122111112112121221111121112121212212121111111111212121212212212121111211121221212212111111111212122121211111121212121212212122121111112212121221212" };
const costAt = (scale: number): typeof FAR => scale < 6 ? FAR : scale < 24 ? NEARER : NEAR;

interface Part { ms: number; to?: number; rest?: boolean; whole?: boolean; frames?: typeof FAR }
interface Seen { sharp: number; far: number; gaps: number[]; ratios: number[] }

function tour(cost = costAt, level = new MotionLevel()) {
  let now = 0, scale = 3.41, n = 0;
  /** `to`: the wheel turns until that scale. Over the whole city seven of eight pictures at rest are an older one (still-layer.ts), unless it is drawn `whole`. */
  return ({ ms, to = scale, rest = false, whole = false, frames }: Part): Seen => {
    const seen: Seen = { sharp: 0, far: 0, gaps: [], ratios: [] }, begun = now, from = scale;
    for (; now < begun + ms; n++) {
      scale = from * (to / from) ** Math.min(1, (now - begun + FRAME) / ms);
      const ratio = level.ratio(!rest, 2, AREA, 1, true, scale, 1512 / scale > WIDE), frame = level.frame(!rest), far = scale < 6, kept = rest && far && !whole;
      const part = frames ?? cost(scale), line = ratio === 2 ? part.sharp : part.soft, gap = (kept ? 1 : parseInt(line[n % line.length]!, 36)) * FRAME;
      seen.gaps.push(gap); seen.ratios.push(ratio);
      if (ratio === 2) { seen.sharp += gap; if (far) seen.far += gap; }
      now += gap;
      if (kept && n % 8) level.stood(now, gap, frame.level, true); else level.note(now, gap, frame);
    }
    scale = to;
    return seen;
  };
}
const changes = ({ ratios }: Seen): number => ratios.filter((ratio, i) => i && ratio !== ratios[i - 1]).length;
const p95 = ({ gaps }: Seen): number => [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length * .95)]!;
const share = ({ sharp, gaps }: Seen): number => Math.round(sharp / gaps.reduce((sum, gap) => sum + gap, 0) * 100);

test("close to the streets a moving view stays sharp, and over the whole city it is soft", () => {
  const play = tour(), rest = (ms = 3800): Seen => play({ ms, rest: true }), drag = (): Seen => play({ ms: 4500 }), parts: Record<string, Seen> = {};
  rest(9000); parts["drag, city"] = drag(); rest(); parts["wheel in"] = play({ ms: 2400, to: 11.95 });
  rest(); parts["drag, nearer"] = drag(); rest(); parts["wheel closer"] = play({ ms: 2400, to: 41.93, frames: UPLOAD });
  rest(); parts["drag, street"] = drag(); rest(800); parts["wheel out"] = play({ ms: 3450, to: 3.51 });
  rest(800); parts["drag, city again"] = drag();
  const shares = Object.fromEntries(Object.entries(parts).map(([name, part]) => [name, share(part)])), out = shares["wheel out"]!;
  assert.deepEqual({ ...shares, "wheel out": out >= 75 && out < 100 }, { "drag, city": 0, "wheel in": 0, "drag, nearer": 100, "wheel closer": 100, "drag, street": 100, "wheel out": true, "drag, city again": 0 }, `${out}% of the way out`);
  for (const [name, part] of Object.entries(parts)) {
    assert.ok(changes(part) <= 1, `${name} changes ${changes(part)} times`);
    assert.ok(p95(part) <= 2 * FRAME + .1, `${name}: 95 of 100 frames within ${p95(part)} ms`);
  }
});

test("up and down between the city and a street for fifteen minutes: the street stays sharp, and the city is asked a few times", () => {
  const play = tour();
  let asked = 0;
  for (let i = 0; i < 60; i++) {
    play({ ms: 3000, rest: true });
    assert.equal(play({ ms: 1500 }).sharp, 0);
    play({ ms: 1500, to: 41.93 });
    play({ ms: 3000, rest: true });
    assert.equal(share(play({ ms: 3000 })), 100, `street ${i}: what the city costs says nothing about it`);
    const out = play({ ms: 2000, to: 3.41 });
    if (out.far > 100) asked++;
    assert.ok(changes(out) <= 1);
  }
  assert.ok(asked >= 3 && asked <= 6, `asked ${asked} times`);
});

test("a machine that moves the whole city in time learns it on its way out and drags it sharp", () => {
  const play = tour(() => NEAR);
  play({ ms: 1500, to: 41.93 }); play({ ms: 3000, rest: true }); play({ ms: 3000, to: 3.41 }); play({ ms: 1000 }); play({ ms: 2000, rest: true });
  assert.equal(share(play({ ms: 3000 })), 100);
});

test("a machine whose sharp street is late too moves soft there", () => {
  const slower = (line: string): string => [...line].map((frame) => Math.ceil(parseInt(frame, 36) * 1.6).toString(36)).join(""), play = tour(() => ({ ...NEARER, sharp: slower(NEARER.sharp) }));
  play({ ms: 1500, to: 11.95 });
  for (let i = 0; i < 5; i++) { play({ ms: 4000, rest: true }); assert.equal(play({ ms: 3000 }).sharp, 0); }
});

test("a city drawn whole while it opens does not count as one that moves in time", () => {
  const play = tour((scale) => scale < 6 ? LIGHTER : NEAR);
  play({ ms: 4000, rest: true, whole: true });
  assert.equal(share(play({ ms: 1500 })), 0, "a drag while it opens");
  play({ ms: 2000, rest: true, whole: true }); play({ ms: 6000, rest: true });
  assert.equal(share(play({ ms: 4500 })), 0, "a drag later on");
  play({ ms: 3000, rest: true });
  const wheel = play({ ms: 2400, to: 11.95 });
  assert.equal(wheel.far, 0, "the first turn of the wheel");
  assert.ok(changes(wheel) <= 1);
  play({ ms: 3000, rest: true }); play({ ms: 3450, to: 3.51 }); play({ ms: 800, rest: true });
  const again = play({ ms: 4500, frames: { ...LIGHTER, sharp: LIGHTER.sharp.slice(207) } });
  assert.ok(share(again) <= 40 && changes(again) <= 1, `the city again: ${share(again)}% sharp, ${changes(again)} changes`);
});
