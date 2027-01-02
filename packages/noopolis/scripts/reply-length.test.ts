import { expect, it } from "vitest";
import { buildBehaviorTrace } from "@noopolis/model";
import { lengthOptions, lengthSheets, shortAlternative } from "./reply-length.ts";

const full = "Here. Take the spare key with you.";
function clips(speaker = "b", caught = "clear", wrong = false) {
  const line = (tick: number, agent: string, kind: string, fields: object) => ({ tick, agent, kind, place: "home", room: "kitchen", ...fields });
  const idea = (tick: number, id: string, agent: string, text: string, band = "clear") => [
    line(tick, agent, "heard", { line: id, as: "Pat", band }),
    line(tick, agent, "wake", { heardLines: [id], text: "PRIVATE Pat said: “" + text + "”" }),
  ];
  const trace = buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 60, worldEvents: [
    line(0, "old", "say", { line: "0", estimatedSpeechSec: 1, text: "Not prompted yet." }),
    line(1, "b", "heard", { line: "0", as: "Old", band: "clear" }),
    line(5, "a", "say", { line: "a1", estimatedSpeechSec: 1, to: speaker, text: "Keys?" }),
    ...idea(6, "a1", "b", wrong ? "Wallet?" : "Keys?", caught),
    line(6, "b", "hand", { item: "key", transferId: "give", to: "a" }),
    line(6, "b", "say", { line: "b1", estimatedSpeechSec: 3, to: "a", text: full }),
    line(6, "b", "pick", { item: "future" }),
    ...idea(9, "b1", "a", full),
    line(10, "a", "say", { line: "a2", estimatedSpeechSec: 2, to: "b", text: "I'll take it." }),
  ] });
  return lengthOptions(trace, "secret-run");
}

it("uses the first whole sentence without making new words or accepting clipped openings", () => {
  expect(shortAlternative(full)).toBe("Here.");
  expect(shortAlternative("Really, a dog? Well, that's wonderful news.")).toBe("Really, a dog?");
  for (const t of ["Mm... I do not think I can.", "I’m not sure. Maybe tomorrow.", "Dr. Costa will leave it with you tomorrow.",
    "Now or next week? I can do either.", "We can see if the bus comes now."])
    expect(shortAlternative(t)).toBeUndefined();
});

it("reveals only earlier known speech and chosen earlier actions or the next line, never both", () => {
  const input = clips();
  expect(input).toHaveLength(1);
  const { key, sheet } = lengthSheets(input, () => 0);
  expect(key[0]).toMatchObject({ full: "A", source: "secret-run", opening: 1 });
  expect(sheet(false, "lead")).toContain("A “" + full + "”\nB “Here.”");
  expect(sheet(true, "lead")).toContain("A “Here.”\nB “" + full + "”");
  expect(sheet(false, "action")).toContain("just before speaking b offered key");
  expect(sheet(false, "action")).not.toContain("I'll take it");
  expect(sheet(true, "next")).toContain("I'll take it");
  expect(sheet(true, "next")).not.toContain("offered");
  expect(sheet(false, "lead")).not.toMatch(/offered|I'll take it/);
  for (const view of ["lead", "action", "next"] as const)
    expect(sheet(false, view)).not.toMatch(/future|PRIVATE|Not prompted|secret-run/);
  expect(clips("b", "partial")).toEqual([]);
  expect(clips("someone-else")).toEqual([]);
  expect(clips("b", "clear", true)).toEqual([]);
});
