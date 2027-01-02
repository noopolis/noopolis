import { describe, expect, it } from "vitest";
import { replyControl, replyHistory, replyPairs, wordReuse } from "./reply-pairs.ts";

const line = (start: number, speaker: string, text: string, room = "table") => ({ start, speaker, text, room });
const turns = [line(1, "a", "Where is the glue?"), line(3, "b", "Glue? Kitchen."), line(33, "a", "What about the bread?"),
  line(34, "b", "Bread? Gone.")];
const all = () => true;
describe("matched alternatives for a conversation reviewer", () => {
  it("holds channel, voices, exact word count and question form fixed, excluding adjacent exchanges", () => {
    const result = replyPairs(turns, all);
    expect(result.pairs).toHaveLength(1);
    expect(replyControl(result)).toMatchObject({ pairs: 1, compared: 2, better: { original: 2, tied: 0, alternative: 0 } });
    for (const other of [line(34, "c", "Bread? Gone."), line(34, "b", "Bread? Gone.", "door"),
      line(34, "b", "Bread is gone?"), line(34, "b", "Bread gone."), line(34, "b", "GLUE? kitchen."),
      line(32, "b", "Bread? Gone."), line(72, "b", "Bread? Gone.")]) {
      const before = other.start === 32 ? line(31, "a", "What happened?") : line(33, "a", "What happened?");
      expect(replyPairs([...turns.slice(0, 2), before, other], all).pairs).toHaveLength(0);
    }
    expect(replyPairs(turns, (_, r) => r.start !== 3).pairs).toHaveLength(0);
    expect(() => replyPairs([...turns].reverse(), all)).toThrow("Invalid");
  });
  it("does not reuse one turn in multiple probes or disclose other choices in extended context", () => {
    const rows = [line(0, "a", "Not this far back."), line(100, "a", "Do not reveal."),
      line(107, "b", "No tape around."), line(109, "a", "Not audible"), line(110, "c", "Could ask Diego."),
      line(112, "a", "Dinner soon.", "hall"), line(125, "a", "No flour."), line(127, "b", "Fine. Diego, then.")];
    const before = rows[6], after = rows[7], other = rows[1];
    if (!before || !after || !other) throw Error("Invalid test");
    const history = replyHistory(rows, { before, after }, new Set([other]), r => r.speaker === "c");
    expect(history.map(l => l.text)).toEqual(["No tape around.", "Could ask Diego."]);
    const many = [...turns, line(35, "a", "Any milk?"), line(68, "b", "Milk? No."), line(70, "a", "Any tea?")];
    const used = replyPairs(many, all).pairs.flatMap(p => [p.first.before, p.first.after, p.second.before, p.second.after]);
    expect(new Set(used).size).toBe(used.length);
  });
  it("exposes ties and the echo exploit while retaining only counts in the control", () => {
    expect(wordReuse("Got tape?", "No luck.", "Open it.")).toEqual({ original: 0, alternative: 0, echo: 2 });
    expect(JSON.stringify(replyControl(replyPairs(turns, all)))).not.toContain("Glue");
    expect(replyControl(replyPairs([], all))).toMatchObject({ pairs: 0, compared: 0, eligible: 0 });
  });
});
