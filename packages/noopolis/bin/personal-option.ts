/** How people choose, from the run's options. The expression belongs to the personal choice and changes nothing without it. */
export function personalOption(mode: string | undefined, expression: string | undefined, structured: boolean | undefined) {
  if (mode && mode !== "plain" && !(mode === "words" && structured)) throw Error("Expected plain, or words with --structured-actions, for --personal-choice.");
  if (expression !== undefined && (expression !== "personal" || !mode)) throw Error("Expected personal, together with --personal-choice, for --personal-expression.");
  return mode ? { personal: { mode: mode as "plain" | "words", ...(expression && { expression: "personal" as const }) } } : {};
}
