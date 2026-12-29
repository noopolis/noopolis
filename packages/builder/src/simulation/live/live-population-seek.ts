import type { LiveSession, LiveStep, SimEvent } from "./live-types.ts";
import { isTransmissionEvent } from "./live-transmissions.ts";

// The coarse schedule changes stop queues and vehicle clearance. Keep the same decisions,
// traffic and events as play. Only the observations between samples can be cheaper.
export function populationSteps(advance: (loop: number, summary: boolean) => LiveStep, tick: () => number,
  end: number, collectEvents: boolean, initial: (loop: number) => LiveStep) {
  let last: LiveStep | undefined;
  const step = (loop = 0): LiveStep => last = advance(loop, false);
  const seekCoarse: NonNullable<LiveSession["seekCoarse"]> = (target, loop = 0, onSample, every = 1, _handoff, onEvents) => {
    const from = tick(), to = Math.min(end, Math.max(from, Math.floor(target)));
    if (!Number.isInteger(every) || every < 1) throw new RangeError("Invalid sample interval");
    // Population-day recordings always expose just the landing tick. Other sessions
    // use the events passed during the jump for their activity feed. Either way the landing keeps every scheduled
    // bulletin's events the jump passed, so the run's record holds the whole transmission ledger.
    const messages: unknown[] = [], events: SimEvent[] = [], sent: SimEvent[] = [];
    while (tick() < to) {
      const sample = onSample && (tick() + 1 - from) % every === 0;
      last = advance(loop, !sample && tick() + 1 < to);
      if (sample) onSample(last);
      onEvents?.(last.events);
      if (collectEvents) for (const event of last.events) events.push(event);
      else for (const event of last.events) if (isTransmissionEvent(event) || event.kind === "road.accident") sent.push(event);
      for (const message of last.messages) messages.push(message);
    }
    last ??= initial(loop);
    return { ...last, messages, events: collectEvents ? events : [...last.events.filter((e) => !isTransmissionEvent(e) && e.kind !== "road.accident"), ...sent] };
  };
  return { step, seekCoarse };
}
