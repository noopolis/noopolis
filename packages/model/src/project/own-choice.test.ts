import { expect, it } from "vitest";
import { ownChoice, setOwnChoice } from "./own-choice.ts";

it("is off until it is turned on, and leaves no trace when it is off again", () => {
  const project = { liveSession: { startMinute: 60 } as Record<string, unknown> };
  expect([ownChoice(undefined), ownChoice({}), ownChoice(project)]).toEqual([false, false, false]);
  setOwnChoice(project, true);
  expect([ownChoice(project), project.liveSession["startMinute"]]).toEqual([true, 60]);
  setOwnChoice(project, false);
  expect(project.liveSession).toEqual({ startMinute: 60 });
});
