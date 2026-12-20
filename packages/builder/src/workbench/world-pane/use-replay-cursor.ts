// The tick a timeline replay shows for a project, or undefined while the live run shows: an instrument that keeps its own
// history reads up to it, never past it.
import * as React from "react";
import { onReplayTick, replayTick } from "../shared/index.ts";

export function useReplayCursor(projectId: string): number | undefined {
  return React.useSyncExternalStore(onReplayTick, () => replayTick(projectId));
}
