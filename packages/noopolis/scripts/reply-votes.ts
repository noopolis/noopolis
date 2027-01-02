/** The second file shows the same probes with the two alternatives reversed.
 * Preference for the recorded words is an observation, not an answer key for realism. */
export function scoreChoices(keys: readonly string[], first: string, second: string) {
  const read = (raw: string, reversed: boolean) => {
    const votes = raw.toUpperCase().replace(/\s/gu, "");
    if (!keys.length || votes.length !== keys.length || !/^[ABTNU]+$/u.test(votes)) throw Error("Expected one A/B/T/N/U vote per probe.");
    return keys.map((key, i) => {
      if (key !== "A" && key !== "B") throw Error("Invalid answer key.");
      const vote = votes[i];
      return vote === "T" ? "both" : vote === "U" ? "unsure" : vote === "N" ? "neither" :
        (key === vote) !== reversed ? "original" : "alternative";
    });
  };
  const left = read(first, false), right = read(second, true);
  const ids = (kind: string, match: boolean) => left.flatMap((v, i) => (match ? v === kind && v === right[i] : v !== right[i]) ? [i + 1] : []);
  const counts = (votes: string[]) => Object.fromEntries(["original", "alternative", "both", "neither", "unsure"].map(k => [k, votes.filter(v => v === k).length]));
  return { probes: keys.length, first: counts(left), second: counts(right), agree: left.filter((v, i) => v === right[i]).length,
    original: ids("original", true), alternative: ids("alternative", true), both: ids("both", true),
    neither: ids("neither", true), unsure: ids("unsure", true), disagreements: ids("", false) };
}
