// Tonal action treatments, defined as [data-tone] blocks in colors.css. "violet" (Soft Iris) links
// World builder to Simfile's signature hue; "neutral" and "blue" remain available options.
export const tones = ["neutral", "blue", "violet"] as const;
export type Tone = (typeof tones)[number];
export const worldActionTone: Tone = "violet";
