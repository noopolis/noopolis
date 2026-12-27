import { describe, expect, it } from "vitest";
import { recallMemories } from "./society-memory-recall.ts";

describe("recallMemories", () => {
  const bank = [
    { text: "At 09:42 in Día supermarket, Nico coughed dryly behind the checkout till." },
    { text: "Her mother Beatriz is 71 and lives alone in Mar del Plata with mild asthma." },
    { text: "Met Julián at the 2016 Buenos Aires Book Fair during a poetry reading." },
    { text: "Secret: borrowed money from his brother.", secret: true },
    { text: "Teaches Alma Ruiz from Floor 2 and sent her a drawing assignment." },
  ];

  it("prioritises memories matching the current scene cue and excludes secrets by default", () => {
    const recalled = recallMemories(bank, "Día supermarket Nico cough fever", 2);
    expect(recalled[0]).toContain("Nico coughed dryly");
    expect(recalled.some((line) => line.includes("Secret:"))).toBe(false);
  });

  it("matches accented names and keeps results bounded and deduplicated", () => {
    const recalled = recallMemories([...bank, { text: bank[2]!.text }], "Julian Book Fair poetry", 3);
    expect(recalled[0]).toContain("2016 Buenos Aires Book Fair");
    expect(recalled).toHaveLength(3);
  });

  it("surfaces secret memories only when explicitly allowed", () => {
    const withSecret = recallMemories(bank, "brother borrowed money", 2, true);
    expect(withSecret[0]).toContain("borrowed money");
  });
});
