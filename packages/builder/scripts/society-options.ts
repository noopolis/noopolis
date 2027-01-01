import type { ApplausePlace, AttachedBundle, ContagionConfig, DressRules, NetworkSpec } from "@noopolis/model";
import type { AgentMindSpec, MindPlace } from "./society-bodies.ts";
import type { SeedMarks } from "./society-seed.ts";
import type { LocalAsk } from "./society-models.ts";
import type { RunModel } from "./society-payload.ts";
import type { SocietyEvent } from "./society-events.ts";
import type { ScenePerson } from "./society-scene.ts";
import type { MindConfigInput } from "./society-mind-config.ts";

export interface SocietyOptions {
  agents: AgentMindSpec[]; residents?: ScenePerson[]; seeds?: Record<string, string>; savedProject?: string; marks?: SeedMarks;
  places: (MindPlace & { bundles?: AttachedBundle[]; members?: string[]; label?: string })[];
  packages?: string[]; networks?: NetworkSpec[];
  models: Record<string, RunModel>; narrator: RunModel | null; local: LocalAsk | null; seed: string; beatMs: number;
  startDate?: string | undefined; calendarPlace?: ApplausePlace | undefined; focusPlace?: string | undefined; clothing?: DressRules | undefined;
  contagion?: ContagionConfig | undefined; councilMode?: "always" | "selective" | undefined;
  personalReplay?: boolean; mindConfig?: MindConfigInput | undefined; captureTraining?: boolean;
  post: (event: SocietyEvent) => void;
}
