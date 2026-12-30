import type { WakeTiming } from "@noopolis/model";

/** The reason for a decision is recorded at selection. Rendering the prompt
 * can yield while the clock advances. Never include a private signal payload. */
export function decisionClock() {
  const scheduled = new Map<string, { source: "initial" | "routine" | "waiting"; due: number; delaySec: number }>();
  const selections = new Map<string, { at: number; timing: WakeTiming }>();

  function schedule(id: string, now: number, delaySec: number, source: "initial" | "routine" | "waiting" = "routine") {
    scheduled.set(id, { source, due: now + delaySec, delaySec });
  }

  function select(id: string, at: number, now: number, signalReadySec?: number) {
    const next = scheduled.get(id);
    if (signalReadySec !== undefined) {
      selections.set(id, { at, timing: { source: "signal", lateSec: now - signalReadySec } });
    } else if (next) {
      selections.set(id, { at, timing: { source: next.source, delaySec: next.delaySec, lateSec: now - next.due } });
    }
  }

  function timing(id: string, at: number) {
    const choice = selections.get(id);
    return choice?.at === at ? choice.timing : undefined;
  }

  return { schedule, select, timing, due: (id: string) => scheduled.get(id)?.due,
    forget(id: string) { scheduled.delete(id); selections.delete(id); },
    reset() { scheduled.clear(); selections.clear(); },
  };
}
