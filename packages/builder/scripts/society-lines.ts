// What the observer reads about a run's talk: every inner council each person held, everything behind each line
// said aloud (each prompt, raw reply and push) and every model call the run made (society-model-calls.ts), all of
// them, never only the latest few. None of it reaches the world record or any agent.
import type { Council } from "./society-council.ts";
import type { LineTrace } from "./society-talk.ts";

export function lineRecords() {
  const councils = new Map<string, Council[]>();
  const traces = new Map<string, LineTrace[]>();
  const calls: Readonly<Record<string, unknown>>[] = [];
  const add = <T>(map: Map<string, T[]>, agent: string, entry: T): void => {
    const list = map.get(agent);
    if (list) list.push(entry);
    else map.set(agent, [entry]);
  };
  return {
    council: (council: Council): void => add(councils, council.agent, council),
    trace: (trace: LineTrace): void => add(traces, trace.agent, trace),
    /** One model call, as `modelCalls` records it, with the moment it finished. */
    model: (call: Readonly<Record<string, unknown>>): void => { calls.push(call); },
    /** Every model call so far, oldest first. */
    calls: calls as readonly Readonly<Record<string, unknown>>[],
    /** Every council the person held, oldest first. */
    councils: (agent: string): Council[] => [...councils.get(agent) ?? []],
    /** What was behind the line the agent said on `beat`, or null when it kept none. */
    line: (agent: string, beat: number, text?: string): LineTrace | null =>
      traces.get(agent)?.findLast((trace) => trace.beat === beat && (text === undefined || trace.said === text)) ?? null,
  };
}

export type LineRecords = ReturnType<typeof lineRecords>;
