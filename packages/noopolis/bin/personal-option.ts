/** How people choose, from the run's options. The expression belongs to the personal choice and changes nothing without it. */
export function personalOption(mode: string | undefined, expression: string | undefined, structured: boolean | undefined, goals?: string) {
  if (mode && mode !== "plain" && !(mode === "words" && structured)) throw Error("Expected plain, or words with --structured-actions, for --personal-choice.");
  if (expression !== undefined && (expression !== "personal" || !mode)) throw Error("Expected personal, together with --personal-choice, for --personal-expression.");
  if (goals !== undefined && (goals !== "local" || !mode)) throw Error("Expected local with --personal-choice for --personal-goals.");
  return mode ? { personal: { mode: mode as "plain" | "words", ...(goals && { goals: "local" as const }), ...(expression && { expression: "personal" as const }) } } : {};
}
