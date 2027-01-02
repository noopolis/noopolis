import { EXCLUSIVE_HOME_PROPS as EXCLUSIVE } from "@noopolis/model";

/** The physical task and the reason to pay attention have independent lifetimes. */
export interface HomeTask {
  /** Time for the whole serving, including any earlier eating before an interruption. */
  portionSec?: number;
  /** Work already done when an ongoing task first enters the recording. */
  elapsedSec?: number;
  /** Work in the person's own words. */
  open?: true;
  /** Time of one's own, not work. */
  easy?: true;
  resumedFrom?: string;
  pantryTaskId?: string;
  agent: string;
  taskId: string;
  place: string;
  room: string;
  zone?: string;
  toolId?: string;
  materialId?: string;
  prop: string;
  action: string;
  startedSec: number;
  durationSec: number;
}

export { EXCLUSIVE };

/** An observer can see occupied equipment in the same room, without seeing another person's plan. */
export function visibleWork(active: ReadonlyMap<string, HomeTask>, id: string, place: string | undefined, room: string | undefined,
  nameOf: (who: string) => string, now: number) {
  const exclusive = new Set<string>(), entries: { taskId: string; agent: string; thing: string; action: string; text: string; easy?: true }[] = [];
  for (const task of active.values()) {
    if (!room || !place || task.room !== room || task.place !== place || task.agent === id) continue;
    const busy = EXCLUSIVE.has(task.prop);
    if (busy) exclusive.add(task.prop);
    const remaining = Math.max(1, Math.ceil((task.startedSec + task.durationSec - now) / 10)) * 10;
    entries.push({ taskId: task.taskId, agent: task.agent, thing: task.prop, action: task.action, ...(task.easy && { easy: true as const }), text: `${nameOf(task.agent)} is using the ${task.prop} to ${task.action}.`
      + (busy ? ` It is occupied for about ${remaining}s. You can wait for the ${task.prop}.` : "") });
  }
  return { exclusive, entries, notes: entries.map(e => e.text) };
}
