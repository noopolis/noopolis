// A run that starts at 09:15, as Berlin's newsroom does, played through the next day's dusk on the production path
// (forecast-replay-test-support.ts): the late start, normal 15-minute and 5-second timing, skipped frames, a jump
// over 10:45 and a storm after it.
import assert from "node:assert/strict";
import { test } from "vitest";
import { type RunWeather } from "@noopolis/model";
import { registryWorld } from "../../simulation/catalog/index.ts";
import { bulletinLine, calibration, isWait } from "./forecast-products.ts";
import { FIVE_SECONDS, hourly, play, report, START } from "./forecast-replay-test-support.ts";


test("a 09:15 start: day 1 says why it has no reports, day 2 issues at 11:00 and closes at dusk on real rain", () => {
  const [before, ...rest] = play([[0, 645], [0, 660], [0, 720], [0, 1140], [1, 645], [1, 660], [1, 720], [1, 1140]]);
  assert.ok(before && isWait(before) && /first bulletin is issued at 11:00/.test(before.wait), "nothing before the first 11:00");
  const [issue, noon, dusk1, lastNight, issue2, noon2, dusk2] = rest.map((state) => isWait(state) ? assert.fail(state.wait) : state);
  assert.equal(issue?.when, "Today");
  assert.equal(issue?.modern, null);
  assert.equal(issue && bulletinLine(issue), "No bulletin", "an empty bulletin is never shown as issued");
  assert.equal(issue?.why.modern, "The run began at 09:15, after the 07:45 reading it needs. Tomorrow's report is the first.");
  assert.equal(noon?.why.ancient, "The run began at 09:15 in daylight, after sunrise. Tomorrow's call is the first.");
  assert.ok(dusk1?.closed, "day 1 closes at its dusk with nothing to judge");
  assert.equal(lastNight?.when, "Yesterday", "before 11:00 on day 2 the office still reports day 1");
  assert.equal(lastNight?.modern, null);
  assert.equal(issue2?.when, "Today");
  assert.equal(issue2?.date, "1 Nov");
  assert.deepEqual(issue2?.modern?.chances.map((c) => Math.round(c.chance * 100)), [62, 52, 48, 43, 40, 42], "the same bulletin as on the hourly record");
  assert.deepEqual(issue2?.modern?.chances, hourly);
  assert.equal(issue2 && bulletinLine(issue2), "Issued 11:00");
  assert.equal(issue2?.ancient, null, "the ancient call waits for noon");
  assert.equal(noon2?.ancient?.call, "likely");
  assert.equal(noon2?.rainAt, 675, "the 11:00 to 12:00 hour was wet, so the first quarter after the issue is");
  assert.equal(noon2?.closed, false);
  assert.ok(dusk2?.closed);
  assert.equal(dusk2?.verdict?.sentence, "Both reports fit this day. One day cannot validate a probability.");
});

test("5-second playback reads the frames at 07:45:00, 10:45:00, sunrise and 12:00:00 themselves", () => {
  const [issue, noon] = play([[1, 660], [1, 720]], { tick: FIVE_SECONDS }).map(report);
  assert.equal(issue?.modern?.readAt, 645, "the 10:45:00 frame");
  assert.equal(issue?.modern?.earlierAt, 465, "the 07:45:00 frame");
  assert.deepEqual(issue?.observed.modern, { earlier: 465, now: 645 }, "the documented inputs, not the frame before them");
  assert.deepEqual(issue?.modern?.chances, hourly);
  assert.equal(noon?.observed.noon, 720);
  assert.deepEqual(noon?.issued, { modern: 660, ancient: 720 }, "issued on the 11:00:00 and 12:00:00 frames");
  assert.equal(noon?.observed.sunrise, noon?.sunrise, "the reading taken at the light's crossing");
});

test("skipped frames read the latest frame at or before each mark and show its real time", () => {
  const [issue] = play([[1, 660]], { tick: FIVE_SECONDS, delivered: (tick) => tick % 7 === 0 }).map(report);
  const at = issue?.observed.modern ?? assert.fail(issue?.why.modern ?? "no inputs");
  assert.ok(at.now <= 645 && at.now > 644, `10:45 read at ${at.now}`);
  assert.ok(at.earlier <= 465 && at.earlier > 464, `07:45 read at ${at.earlier}`);
  assert.deepEqual(issue?.modern?.chances, hourly);
});

test("nothing after 10:45 reaches the bulletin, whatever the sky does next", () => {
  const storm = (day: number, minute: number, w: RunWeather): RunWeather => day === 1 && minute > 645 ? { ...w, cloud: 1, humidity: 1, rain: 1, precip: 20 } : w;
  const [plain] = play([[1, 660]], { tick: FIVE_SECONDS }).map(report), [stormy] = play([[1, 660]], { tick: FIVE_SECONDS, tamper: storm }).map(report);
  assert.deepEqual(stormy?.modern, plain?.modern);
});

test("a jump over 10:45 leaves the bulletin missing and names the last reading it had", () => {
  const jump = (tick: number): boolean => { const at = (START + tick * FIVE_SECONDS) - 1440; return at < 10 * 60 + 25 || at > 11 * 60 + 5; };
  const [issue] = play([[1, 666]], { tick: FIVE_SECONDS, delivered: jump }).map(report);
  assert.equal(issue?.modern, null);
  assert.equal(bulletinLine(issue ?? assert.fail("no report")), "No bulletin");
  assert.match(issue.why.modern ?? "", /^No reading in the quarter before 10:45: the last was at 10:24:55\./);
});

test("the office names Schiphol as its calibration and claims no accuracy elsewhere", () => {
  const amsterdam = calibration(registryWorld("society/amsterdam")), berlin = calibration(registryWorld("society/scene-clank-and-slop"));
  assert.equal(amsterdam.local, true);
  assert.match(amsterdam.limit, /KNMI Schiphol hourly records, 2011 to 2022/);
  assert.equal(berlin.local, false);
  assert.equal(berlin.short, "Schiphol records · Not checked for Berlin");
  assert.equal(berlin.limit, "Fitted on KNMI Schiphol hourly records, 2011 to 2022. No accuracy is claimed for Berlin: it was measured at Schiphol only.");
});
