import type { PersonalSettings } from "./personal-choice.ts";
export type MindFidelityPreset = "lite" | "everyday" | "deep";
export type PsycheLens = "none" | "jungian" | "bdi" | "ifs" | "big5";
export type DeliberationMode = "s1" | "adaptive" | "s2";

export interface MindFeatures {
  sleep: boolean;
  dreams: boolean;
  habits: boolean;
  homeProps: boolean;
  epistemicShops: boolean;
  interoception: boolean;
  pantry: boolean;
  surprise: boolean;
  coalaMemory: boolean;
  concordiaComponents: boolean;
  theoryOfMind: boolean;
  deliberation: DeliberationMode;
  psyche: PsycheLens;
}

export interface MindConfigInput {
  personal?: PersonalSettings;
  preset?: MindFidelityPreset;
  psyche?: PsycheLens;
  deliberation?: DeliberationMode;
  overrides?: Partial<MindFeatures>;
}

/** Per-feature overrides apply last, including explicit false values. */
export function resolveMindConfig(input: MindConfigInput = {}, hasJungianParts = false): MindFeatures {
  const full = input.preset !== "lite";
  const lens = full && hasJungianParts ? "jungian" : input.preset === "deep" ? "bdi" : "none";
  return {
    sleep: true,
    dreams: full,
    habits: full,
    homeProps: true,
    epistemicShops: true,
    interoception: full,
    pantry: full,
    surprise: full,
    coalaMemory: full,
    concordiaComponents: full,
    theoryOfMind: full,
    deliberation: input.deliberation ?? (full ? "adaptive" : "s1"),
    psyche: input.psyche ?? lens,
    ...input.overrides,
  };
}
