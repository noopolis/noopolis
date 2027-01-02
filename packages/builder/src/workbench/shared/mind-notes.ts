// What the minds report without a word: where somebody is indoors, what they wear and what goes through their head.
import { settleMindHomes } from "../../worlds/contract/index.ts";
import { freshIndoors, indoorTick, noteIndoors, showIndoors } from "./indoor-tape.ts";
import { isWornChange, noteWorn } from "./live-worn.ts";
import { clearCognition, isCognition, noteAside, noteCognition } from "./mind-cognition.ts";
import { replayTick } from "./replay-tick.ts";

/** A step a reopened run's people lived before (scripts/lived-tape.ts). */
interface PastStep { tick: number; simTimeSec?: number; events: object[] }

/** Notes one such change; false for any other message. */
export function noteQuiet(projectId: string, data: object, past?: PastStep): boolean {
  const says: unknown = Reflect.get(data, "says");
  if (typeof says === "string" && says) noteAside(projectId, String(Reflect.get(data, "agent")), { text: says, time: String(Reflect.get(data, "time") ?? ""), tick: past?.tick ?? indoorTick(projectId) });
  if (noteIndoors(projectId, data, past && { tick: past.tick, sec: past.simTimeSec })) return true;
  const kind: unknown = Reflect.get(data, "kind");
  if (kind === "fresh") { freshIndoors(projectId); clearCognition(projectId); }
  if (kind === "worn" && isWornChange(data)) noteWorn(projectId, data);
  if (kind === "cognition" && isCognition(data)) noteCognition(projectId, data.agent, data.time, data.tick, data.entry);
  return kind === "fresh" || kind === "worn" || kind === "cognition";
}

/** Notes the steps people lived again after their run was opened from disk, and shows everybody once all are in. */
export function notePast(projectId: string, { steps = [], last }: { steps?: PastStep[]; last?: boolean }): void {
  for (const step of steps) for (const event of step.events) noteQuiet(projectId, event, step);
  if (last) { showIndoors(projectId, replayTick(projectId)); settleMindHomes(true); }
}
