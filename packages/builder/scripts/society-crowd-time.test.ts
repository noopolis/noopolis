import { expect, it } from "vitest";
import { setup } from "./society-autonomy-fixture.ts";

/** A whisper at one metre in an otherwise quiet kitchen lies exactly on
 * the clear boundary. One other recent voice makes it partial. */
function sample(before: number, after: number, reset = false, coarse = false) {
  const { view, world, clock } = setup();
  for (const id of ["lucia", "diego", "alma"]) world.of(id).spot = "kitchen";
  const at = (sec: number) => {
    clock.minute = Math.floor(sec / 60) % 1440;
    clock.day = Math.floor(sec / 86400);
    if (!coarse) view.simTimeSec = sec;
  };
  at(before);
  world.clock(2);
  world.speak("alma", "Where are the keys?", "normal");
  at(after);
  world.clock(reset ? 0 : 3);
  const { heardDetails } = world.speak("lucia", "Please pass the phone so I can call work.", "whisper");
  return heardDetails.find(r => r.agent === "diego")?.band;
}

it("uses the last minute of speech starts regardless of clock minute or calendar day", () => {
  for (const start of [0, 35, 59, 86380, 86400]) {
    for (const elapsed of [0, 1, 59, 60]) expect(sample(start, start + elapsed)).toBe("partial");
    for (const elapsed of [61, 119, 120, 86400]) expect(sample(start, start + elapsed)).toBe("clear");
  }
});

it("clears a prior session's speech even when local times overlap", () => {
  expect(sample(900, 12)).toBe("clear");
  expect(sample(50, 75, true)).toBe("clear");
  expect(sample(86340, 86400, false, true)).toBe("partial");
  expect(sample(86340, 86460, false, true)).toBe("clear");
});
