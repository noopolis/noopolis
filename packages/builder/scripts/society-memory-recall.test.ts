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

  it("rotates memories when recentlyUsed cooldown is supplied and normalises long boilerplate", () => {
    const first = recallMemories(bank, "quiet morning tea", 2);
    const second = recallMemories(bank, "quiet morning tea", 2, false, new Set(first.map((m) => m.toLowerCase())));
    expect(second[0]).not.toBe(first[0]);
    expect(new Set([...first, ...second]).size).toBeGreaterThan(2);

    const verbose = { text: "Long rambling biography covering guitar cables, podcast microphones, bicycle spokes, balcony herbs, laundry detergent, old vinyl records, football scores, bakery croissants, and asthma inhalers." };
    const crisp = { text: "Beatriz needs her asthma inhaler refilled." };
    expect(recallMemories([verbose, crisp], "asthma inhaler", 1)[0]).toBe(crisp.text);
  });
});
