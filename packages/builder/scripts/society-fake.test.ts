import { describe, expect, it } from "vitest";
import { scriptSteps } from "./society-fake.ts";

describe("scripted test minds", () => {
  // An agent's brief carries her instructions and then more of her profile: the script ends with its line.
  it("reads a script's steps up to the end of its line", () => {
    const brief = 'Care for the house.\nScript: say {"on":"phone","to":"@wim","text":"Dinner?"} | say {"on":"agora","text":"Quiet."}\n\nYou live at the De Vries household.';
    expect(scriptSteps(brief)).toEqual([
      { name: "say", arguments: { on: "phone", to: "@wim", text: "Dinner?" } },
      { name: "say", arguments: { on: "agora", text: "Quiet." } },
    ]);
  });
});
