// Tonal action treatments, defined as [data-tone] blocks in colors.css. "green" is the current World builder
// button; "neutral", "blue" and "violet" are the candidates. Changing worldActionTone switches it everywhere.
export const tones = ["green", "neutral", "blue", "violet"] as const;
export type Tone = (typeof tones)[number];
export const worldActionTone: Tone = "green";
