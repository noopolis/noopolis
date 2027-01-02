import { expect, test } from "vitest";
import { readAims } from "./personal-life-reader.ts";
import type { LifeProfile } from "./personal-life-types.ts";

const me = (goal: string, more: Partial<LifeProfile> = {}): LifeProfile => ({ id: "me", name: "Ada Roth", goal, names: { ben: "Ben", cleo: "Cleo" }, ties: [{ other: "ben", type: "Is friends with" }, { other: "cleo", type: "Knows" }], ...more });
const read = (goal: string) => {
  const p = me(goal), cut = (w?: readonly [string, number, number]) => w && goal.slice(w[1], w[2]);
  return readAims(p).aims.map(a => ({ how: a.how, clause: cut(a.words), person: a.person?.id ?? cut(a.person?.words), thing: cut(a.thing), time: cut(a.time?.words), worry: cut(a.worry), known: a.known }));
};

test("a goal becomes aims in parts, and every part points at its own words", () => {
  expect(read("Repair the leaking gutter before noon, help Ben with the crates, and get some sleep because my back hurts.")).toMatchObject([
    { how: "work", thing: "the leaking gutter", time: "before noon" }, { how: "see", person: "ben" }, { how: "rest", worry: "because my back hurts" }]);
});
test("the work of another person is never an own aim", () => {
  const aims = read("Ben should buy the paint. Sand the door.");
  expect(aims).toHaveLength(1);
  expect(aims[0]).toMatchObject({ how: "work", thing: "the door" });
});
test("keeping away and not telling are no work to do", () => {
  expect(read("Stay away from Cleo today.")[0]).toMatchObject({ how: "avoid", person: "cleo" });
  expect(read("Water the ferns, and not think about the letter.").map(a => a.how)).toEqual(["work", "avoid"]);
  expect(read("Not let Ben see the gift.")[0]?.how).toBe("keep");
});
test("a feeling with no plan gives no aim", () => {
  expect(read("The evenings are long now.").filter(a => a.how !== "open")).toEqual([]);
});
test("the time keeps its clock when the sentence names an event first", () => {
  const p = me("Glaze the bowls before the kiln slot at eleven."), [aim] = readAims(p).aims;
  expect(aim?.time).toMatchObject({ minute: 660, before: true });
});
test("a new sentence part with and, a second wish and a refusal each start an own aim", () => {
  expect(read("Sand the door; afterwards sort the nails; and do not tell Cleo that the lamp is broken.").map(a => a.how)).toEqual(["work", "work", "keep"]);
  expect(read("I want to sand the door by noon, and I would like to spend a little time with Ben.")).toMatchObject([{ how: "work" }, { how: "see", person: "ben" }]);
  expect(read("I don't want to read aloud.")[0]?.how).toBe("avoid");
});
test("guarding somebody from a thing is not keeping away from that person", () => {
  expect(read("Keep Ben away from the hot oven.")[0]?.how).toBe("keep");
  expect(read("Keep away from Ben.")[0]?.how).toBe("avoid");
});
