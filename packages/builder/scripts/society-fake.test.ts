import { describe, expect, it } from "vitest";
import { scriptSteps } from "./society-fake.ts";

describe("scripted test minds", () => {
  // An agent's brief joins her instructions and her day with spaces: the script ends with its last step.
  it("reads a script's steps and stops where the brief goes on", () => {
    const brief = 'Care for the house.\nScript: say {"on":"phone","to":"@wim","text":"Dinner? {or | not}"} | say {"on":"agora","text":"Quiet."} You live at the De Vries household.';
    expect(scriptSteps(brief)).toEqual([
      { name: "say", arguments: { on: "phone", to: "@wim", text: "Dinner? {or | not}" } },
      { name: "say", arguments: { on: "agora", text: "Quiet." } },
    ]);
    expect(scriptSteps("Script: look | sleep")).toEqual([{ name: "look", arguments: {} }, { name: "sleep", arguments: {} }]);
  });
});
