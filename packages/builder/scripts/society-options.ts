import type { ApplausePlace, AttachedBundle, ContagionConfig, DressRules, NetworkSpec } from "@noopolis/model";
import type { AgentMindSpec, MindPlace } from "./society-bodies.ts";
import type { SeedMarks } from "./society-seed.ts";
import type { LocalAsk } from "./society-models.ts";
import type { RunModel } from "./society-payload.ts";
import type { SocietyEvent } from "./society-events.ts";
import type { ScenePerson } from "./society-scene.ts";
import type { MindConfigInput } from "./society-mind-config.ts";
import type { Key, Morning, MorningInput } from "./personal-morning-types.ts";
import type { WorldObservation } from "./society-observation.ts";

interface MorningRun {
  observe(next: WorldObservation): void;
  step(): void;
  stop(): void;
  idle(): Promise<void>;
  snapshot(): Pick<Morning, "people" | "moves" | "food" | "market">;
}
export type CreateMorning = (options: SocietyOptions) => Promise<MorningRun>;
export type LiveMorning = (options: SocietyOptions, key: Key, create: CreateMorning) => Promise<Morning>;

export interface SocietyOptions {
  agents: AgentMindSpec[]; residents?: ScenePerson[]; seeds?: Record<string, string>; savedProject?: string; marks?: SeedMarks;
  places: (MindPlace & { bundles?: AttachedBundle[]; members?: string[]; label?: string })[];
  packages?: string[]; networks?: NetworkSpec[];
  models: Record<string, RunModel>; narrator: RunModel | null; local: LocalAsk | null; seed: string; beatMs: number;
  startDate?: string | undefined; calendarPlace?: ApplausePlace | undefined; focusPlace?: string | undefined; clothing?: DressRules | undefined;
  contagion?: ContagionConfig | undefined; councilMode?: "always" | "selective" | undefined;
  personalProjects?: readonly import("./personal-types.ts").ProjectReceipt[];
  morning?: MorningInput | undefined;
  /** Lives the morning when none is saved: here (society-morning-live.ts) or in a worker of its own. */
  liveMorning?: LiveMorning;
  /** Voice sheets (form voice-1), one per person at most: from the file beside the scene, or from a recording. */
  personalVoices?: readonly unknown[];
  recordedRules?: import("./society-rules.ts").RecordedRules;
  /** Saved records of private lives. Without one the rules read the profile. */
  personalLives?: readonly unknown[];
  personalReplay?: boolean; mindConfig?: MindConfigInput | undefined; captureTraining?: boolean;
  post: (event: SocietyEvent) => void;
}
