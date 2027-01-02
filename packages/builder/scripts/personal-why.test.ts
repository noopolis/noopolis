import { expect, it } from "vitest";
import { actWords, choiceEntry } from "./personal-why.ts";
import type { Option, Reason } from "./personal-choice.ts";

const nameOf = (id: string): string => ({ lucia: "Lucía", martin: "Martín" })[id] ?? id;
const why = (...rows: [string, number][]): Reason[] => {
  const all = rows.reduce((sum, [, points]) => sum + Math.abs(points), 0);
  return rows.map(([fact, points]) => ({ fact, points, share: Math.abs(points) / all }));
};
const act = (verb: Option["verb"], params: Option["params"], more: { speech?: NonNullable<Option["speech"]>; target?: string } = {}): Option => ({ verb, params, drive: "comfort", goal: "x", finish: true, ...more });
const laptop = act("use", { thing: "desk", action: "use laptop" });
const shown = (option: Option, ...rows: [string, number][]) => { const entry = choiceEntry(option, why(...rows), nameOf); return entry && [entry.title, entry.text]; };

it("says the act and the strongest facts that spoke for it, never those against it", () => {
  expect(shown(act("use", { thing: "table", action: "eat" }), ["hunger", 2], ["preference", 1], ["within reach", .5], ["effort", -.5])).toEqual(["Table: eat", "hungry 50%, likes it 25%"]);
  expect(shown(act("go", { to: "living room" }), ["Translator", 3], ["duty", 1])).toEqual(["Go to the living room", "is a translator 75%, sense of duty 25%"]);
  expect(shown(act("go", { to: "Día supermarket" }), ["time to leave", 14])).toEqual(["Go to Día supermarket", "time to leave 100%"]);
  expect(shown(act("say", { to: "@lucia" }, { speech: { act: "ask", listener: "lucia", topic: "work" } }), ["company", 2])).toEqual(["Ask Lucía", "wants company 100%"]);
  expect(shown(act("hand", { item: "scissors", to: "@martin" }, { target: "martin" }), ["request", 11])).toEqual(["Hand the scissors to Martín", "was asked for it 100%"]);
  expect(shown(act("use", { thing: "@lucia", action: "nod" }, { target: "lucia" }), ["visible acknowledgement", 12])).toEqual(["Nod to Lucía", "wants to greet without words 100%"]);
});

it("names the room a laptop is used in at home, and the desk at work", () => {
  expect(actWords(laptop, nameOf, "living room")).toBe("Use the laptop in the living room");
  expect(actWords(laptop, nameOf)).toBe("Desk: use laptop");
});

it("keeps a plain pause out of the panel, but not a wait with a reason", () => {
  expect(shown(act("wait", {}), ["short rest", 1.6])).toBeUndefined();
  expect(shown(act("wait", { for: "on duty at the market" }), ["on duty at the market", 1.6])).toEqual(["Wait: on duty at the market", "on duty at the market 100%"]);
});
