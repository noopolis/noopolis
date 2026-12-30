import { expect, it } from "vitest";
import { setup } from "./society-autonomy-fixture.ts";

// One entry for each clear direct address received before the end of a
// logged walk in the first 45 recordings. Only onset, receipt, greeting
// and question flag are retained. Keep the listener, household and seed fixed.
const cases = [
  [8, 9, 1, 0], [6, 8, 1, 1], [3, 4, 1, 0], [7, 9, 1, 0], [7, 8, 1, 0], [3, 5, 0, 1], [2, 3, 0, 0],
  [2, 3, 0, 0], [1, 5, 1, 1], [8, 9, 0, 1], [3, 6, 0, 1], [3, 4, 0, 1], [7, 8, 0, 1], [8, 9, 1, 0],
  [3, 5, 0, 1], [3, 4, 0, 0], [2, 3, 1, 0], [3, 4, 1, 0], [2, 5, 0, 1], [5, 7, 1, 1], [5, 6, 0, 1],
  [2, 3, 1, 0], [3, 4, 1, 0], [6, 7, 0, 0], [6, 7, 1, 0], [1, 3, 0, 1], [6, 7, 0, 1], [3, 4, 1, 0],
  [7, 8, 0, 0], [8, 9, 1, 1], [3, 5, 0, 1], [3, 4, 1, 0], [7, 8, 1, 0], [8, 9, 0, 1],
] as const;

function replay(walking: boolean) {
  return cases.map(([onset, receipt, greeting, question]) => {
    const { view, world, autonomy } = setup();
    const start = 28800;
    view.simTimeSec = start;
    world.of("lucia").spot = "kitchen";
    if (walking) {
      world.roomWalks.set("lucia", start);
      autonomy.wake("lucia", "moved room");
    }
    view.simTimeSec = start + receipt;
    world.of("lucia").heard.push({ line: "q", text: (greeting ? "Morning" : "Ready") + (question ? "?" : "."),
      who: "Diego", speaker: null, called: true, band: "clear", place: "flat", minute: 480, read: false,
      startedSec: start + onset, untilSec: start + receipt });
    autonomy.wake("lucia", question ? "called?" : "called", receipt);
    for (let tick = receipt; tick <= 25; tick++) {
      view.simTimeSec = start + tick;
      if (autonomy.selectWakes(tick, new Set()).some(agent => agent.id === "lucia")) return tick;
    }
    throw Error("No decision within 25 seconds");
  });
}

it("preserves the independent reaction time in a walking listener without advancing unfinished speech", () => {
  const walking = replay(true);
  expect(walking).toEqual(replay(false));
  expect(walking).toHaveLength(34);
  expect(walking.some(t => t < 10)).toBe(true);
  expect(walking.some(t => t >= 10)).toBe(true);
  cases.forEach(([, receipt], i) => expect(walking[i]).toBeGreaterThanOrEqual(receipt));
});
