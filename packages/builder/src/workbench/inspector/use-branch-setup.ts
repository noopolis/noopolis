// A place's What if setup as the user leaves it: the step, arm B's change and its settings, what both arms share, the
// window, the pairs and the chosen moment. It opens from the kept draft, each field only if it still fits what the
// setup offers now, and keeps every change; a save this browser refuses is said once, and the setup still works.
import * as React from "react";
import type { Society, Team } from "@noopolis/model";
import type { Step } from "./BranchSetup.tsx";
import type { Channel, Kind } from "./branch-changes.ts";
import { draftOf, readDraft, saveDraft, type BranchDraft, type DraftChoices } from "./branch-draft.ts";
import { readMoments, type BranchMoment } from "./branch-moments.ts";
import { MEASURES, PRIMARIES, SPANS, type Measure, type Primary, type Span } from "./branch-primary.ts";

export const WINDOWS = [30, 60, 120, 180, 1440] as const;
export const TRIALS = [1, 3, 5, 10, 20] as const;
export const MAX_TEXT = 280;
const STEPS: readonly Step[] = ["moment", "arms", "measure"];
const KINDS: readonly Kind[] = ["staff", "close", "home", "credit", "message", "weather", "withhold"];
const CHANNELS: readonly Channel[] = ["tv", "chat"];

export interface Setup {
  step: Step; kind: Kind; person: string; credit: number; after: number; text: string; channel: Channel; building: string; withheld: string;
  /** The arm the change applies to; the other runs the run as it is. */
  changed: "A" | "B";
  shared: number | null; window: (typeof WINDOWS)[number]; trials: (typeof TRIALS)[number]; chosen: BranchMoment | null;
  measures: Measure[]; primary: Primary; span: Span;
}

/** The whole setup from the fields kept, each falling back to its default; a chosen moment only while it is still saved. */
function fromKept(s: Society, team: Team, kept: Partial<BranchDraft>, people: readonly string[], buildings: readonly string[], creditLimit: number): Setup {
  const chosen = kept.moment ? readMoments(s.id).find((m) => m.run === kept.moment!.run && m.tick === kept.moment!.tick) ?? null : null;
  return {
    step: (kept.step as Step | undefined) ?? "moment", kind: (kept.kind as Kind | undefined) ?? "staff", person: kept.person ?? people[0] ?? "",
    credit: kept.credit ?? creditLimit, after: kept.after ?? 0, text: kept.text ?? team.name + " is open. Come by today.",
    channel: (kept.channel as Channel | undefined) ?? "tv", building: kept.building ?? buildings[0] ?? "", withheld: kept.withheld ?? "", changed: (kept.changed as Setup["changed"] | undefined) ?? "B", shared: kept.shared ?? null,
    window: (kept.window as Setup["window"] | undefined) ?? 60, trials: (kept.trials as Setup["trials"] | undefined) ?? 1, chosen,
    measures: (kept.measures as Measure[] | undefined) ?? ["entries", "visits", "spending"], primary: (kept.primary as Primary | undefined) ?? "entries",
    span: (kept.span as Span | undefined) ?? "all",
  };
}

/** The setup as a draft to keep. */
export const draftFrom = ({ chosen, ...rest }: Setup): BranchDraft => ({ ...rest, moment: chosen && { run: chosen.run, tick: chosen.tick } });

export function useBranchSetup(s: Society, team: Team, people: readonly string[], buildings: readonly string[], messages: readonly string[], creditLimit: number): {
  setup: Setup; set: <K extends keyof Setup>(key: K, value: Setup[K]) => void; saveError: string | undefined;
  /** Opens a kept setup (a named draft) in place of this one, each field only if it still fits. */
  open(raw: unknown): void;
} {
  const choices: DraftChoices = { steps: STEPS, kinds: KINDS, people, channels: CHANNELS, buildings, messages, windows: WINDOWS, trials: TRIALS,
    measures: MEASURES, primaries: PRIMARIES, spans: SPANS, maxText: MAX_TEXT };
  const [setup, setSetup] = React.useState<Setup>(() => fromKept(s, team, readDraft(s.id, team.id, choices), people, buildings, creditLimit));
  const [saveError, setSaveError] = React.useState<string | undefined>();
  React.useEffect(() => setSaveError(saveDraft(s.id, team.id, draftFrom(setup))), [s.id, team.id, setup]);
  const set = React.useCallback(<K extends keyof Setup>(key: K, value: Setup[K]): void => setSetup((was) => (was[key] === value ? was : { ...was, [key]: value })), []);
  const open = (raw: unknown): void => setSetup(fromKept(s, team, draftOf(raw, choices), people, buildings, creditLimit));
  return { setup, set, saveError, open };
}
