// The morning a run of the page begins with. It is lived once, kept beside the saved runs, and used again when the same
// scene opens another time. There is one for each project, the newest.
import { putRunValue, savedRunValue } from "../src/simulation/live/index.ts";
import type { Morning, MorningInput } from "./personal-morning-types.ts";
import type { LiveMorning, SocietyOptions } from "./society-options.ts";
import type { WorldObservation } from "./society-observation.ts";

const at = (project: string): string[] => [project, "morning"];

/** The morning for the run that `shown` opens, or nothing for people who begin in the middle of a day the world has
 * already shown. A run that goes on (`again`) keeps the morning it began with. */
export async function livedMorning(project: string, input: Pick<MorningInput, "project" | "saved">, shown: WorldObservation, again: boolean): Promise<MorningInput | undefined> {
  const kept = (): Promise<Morning | undefined> => savedRunValue<Morning>("mindFeed", at(project)).catch(() => undefined);
  const own = again ? await kept() : undefined;
  if (!own && (shown.tick ?? 0) > 1) return undefined;
  return { ...input, startMinute: own?.startMinute ?? Math.floor(shown.minute), ...(own && { saved: own, own: true }),
    read: kept, keep: (_, morning) => putRunValue("mindFeed", at(project), morning).catch(() => {}) };
}

/** What the page gives the worker that lives a morning: the run, without the parts only this worker holds. */
export type MorningRequest = Omit<SocietyOptions, "post" | "liveMorning" | "local" | "savedProject" | "morning"> & { morning: Pick<MorningInput, "project" | "startMinute"> };
export interface MorningReply { type: "society-morning"; morning?: Morning; error?: string }

/** Has the page live a morning in a worker of its own, which holds the whole street and leaves with it. One at a time. */
export function morningElsewhere(post: (message: object) => void) {
  let waiting: { resolve(morning: Morning): void; reject(error: Error): void } | undefined;
  const live: LiveMorning = options => new Promise((resolve, reject) => {
    const { morning } = options, run: Partial<SocietyOptions> = { ...options };
    if (!morning) return reject(Error("No morning to live."));
    delete run.post; delete run.local; delete run.savedProject; delete run.liveMorning;
    waiting = { resolve, reject };
    post({ kind: "live-morning", request: { ...run, morning: { project: morning.project, startMinute: morning.startMinute } } });
  });
  return {
    live,
    answer({ morning, error }: MorningReply): void {
      const asked = waiting;
      waiting = undefined;
      if (morning) asked?.resolve(morning);
      else asked?.reject(Error(error ?? "The morning was not lived."));
    },
    /** The run ended before its morning did. */
    drop(): void {
      if (!waiting) return;
      waiting.reject(Error("The run stopped."));
      waiting = undefined;
      post({ kind: "live-morning" });
    },
  };
}
