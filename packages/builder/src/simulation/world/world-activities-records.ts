import type { Society } from "@noopolis/model";
import { isRecord } from "./world-types.ts";

// The saved activity state: the plug settings, and per agent the trips before and after the plugs rewrote them.
export interface ActivityRecords { version: 1; settings?: Record<string, unknown>; agents?: Record<string, unknown>; [field: string]: unknown }

export function readActivityRecords(project: Society): ActivityRecords | undefined {
  const state = project.worldActivities;
  if (!isRecord(state) || state.version !== 1) return undefined;
  const { settings, agents, ...rest } = state;
  return { ...rest, version: 1, ...(isRecord(settings) && { settings }), ...(isRecord(agents) && { agents }) };
}

// Activity records are editor-owned trip edits. An actor who is removed from the
// project can take no further part in an escort or park outing.
export function pruneWorldActivities(project: Society): Society {
  const state = readActivityRecords(project);
  if (!state?.agents) return project;
  const ids = new Set(project.people.map(person => person.id));
  if (Object.keys(state.agents).every(id => ids.has(id))) return project;
  const agents = Object.fromEntries(Object.entries(state.agents).filter(([id]) => ids.has(id)));
  return { ...project, worldActivities: { ...state, agents } };
}
