import { expect, it } from "vitest";
import { panelBallots } from "./panel-ballots.ts";

const line = "09:20:12 [flat] ";
const A = "=== Run 09:20:00 to 09:30:00 ===\n" + line + 'al (heard: bo): "Spare keys?"';
const B = "=== Run 09:20:00 to 09:30:00 ===\n" + line + "*bo sets down bread*";
const key = { "first/A.txt": "earlier", "first/B.txt": "later", "second/A.txt": "later", "second/B.txt": "earlier" };
const pair = (a = A, b = B) => ({ first: { A: a, B: b }, second: { A: b, B: a } });
const first = { choice: "A", confidence: 0.7, why: "The interruption felt natural.", A: [["09:20:12", "Spare keys"]], B: [["09:20:12", "sets down bread"]] };
const second = { ...first, choice: "B", A: first.B, B: first.A };

it("keeps source agreement separate from picking the same position twice", () => {
  expect(panelBallots(pair(), { first, second }, key)).toMatchObject({ samePosition: null, sameSource: true, identicalFiles: false,
    readings: [{ source: "earlier" }, { source: "earlier" }] });
  expect(panelBallots(pair(), { first: { ...first, choice: "B" }, second }, key)).toMatchObject({ samePosition: "B", sameSource: false });
  expect(panelBallots(pair(), { first: { ...first, choice: "tie" }, second: { ...second, choice: "unclear", A: [], B: [] } }, key))
    .toMatchObject({ ties: 1, unclear: 1, sameSource: null, samePosition: null });
});

it("accepts exact speech-only remarks and ignores headers, locations and names", () => {
  const speech = (s: string) => line + "bo to alex  “background”\n=== Speech starts · 09:20:00 · 40 seconds observed ===\n" + line + "bo to alex  “" + s + "”";
  const files = pair(speech("Spare keys?"), speech("She sets down bread."));
  expect(panelBallots(files, { first, second }, key).sameSource).toBe(true);
  for (const word of ["alex", "flat", "background", "spare keys", "p"]) {
    expect(() => panelBallots(files, { first: { ...first, A: [["09:20:12", word]] }, second }, key)).toThrow(/excerpt/);
  }
});

it("fails closed for incomplete ballots, wrong files, clocks and keys", () => {
  for (const invalid of [{ choice: "C" }, { why: "" }, { A: [] }, { confidence: 3 }, { B: first.A },
    { A: [["09:20:13", "Spare"]] }, { A: [["09:20:12", "heard"]] }, { B: [["09:20:12", "bo"]] }])
    expect(() => panelBallots(pair(), { first: { ...first, ...invalid }, second }, key)).toThrow();
  expect(() => panelBallots(pair(), { first }, key)).toThrow();
  expect(() => panelBallots({ first: { A, B }, second: { A, B } }, { first, second }, key)).toThrow(/opposite/);
  expect(() => panelBallots(pair(), { first, second }, { ...key, "second/B.txt": "later" })).toThrow(/mapping/);
});
