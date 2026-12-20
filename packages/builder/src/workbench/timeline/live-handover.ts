// A session that takes over from the one playing, after an edit or once the crowd is in, never stops the clock. It
// opens on a worker of its own and catches up behind the live session, which keeps playing: from the start of the
// clock's pass (an open-ended run's earlier days leave nothing behind), it steps every tick in full (a coarse jump skips departures, so anyone due to leave before the edit would stay home) to a tick a little
// ahead of the clock, waits there, and takes over when the clock reaches the tick before. Known practice: a hot
// standby that replays the log in the background before the switchover.
import * as React from "react";
import { openWorldWorker, passStart } from "../../simulation/live/index.ts";
import { replyOf, type PreparedInput } from "./live-log.ts";

/** What the live clock does as it steps from `live` while the session catching up waits at `ready` (null while it
 * still steps): step on its own world, take over the one caught up, or send it further ahead when it fell behind. */
export function chaseMove(live: number, ready: number | null): "step" | "take" | "behind" {
  if (ready === null || ready > live + 1) return "step";
  return ready === live + 1 ? "take" : "behind";
}

/** The tick to catch up to from where the clock stands: the tick itself while paused, else the next tick and twice
 * as many again as the clock plays while the catching-up session steps the `distance` it is behind and that lead, at
 * `pace` clock ticks to each of its own. */
export function chaseTarget(live: number, running: boolean, pace = 0, distance = 0): number {
  if (!running) return live;
  // Near equal speeds the estimate diverges. Budget at most two gaps of lead (the 2x replay case),
  // then measure again if still behind instead of parking the worker minutes into the future.
  const rate = Math.max(0, Math.min(0.5, pace));
  return live + 1 + Math.ceil(2 * rate * distance / (1 - rate));
}

/** The frame a session caught up takes over with, holding only the rules fired on its own tick. A catch-up may step in
 *  coarse chunks, whose last frame carries every rule the chunk fired; the clock already showed those ticks from the
 *  world it played, so they would be recorded twice, or at the wrong tick. */
export function ownTickRules<T extends object>(reply: T): T {
  const { simTime, events } = reply as { simTime?: unknown; events?: unknown };
  if (!Array.isArray(events) || typeof simTime !== "number") return reply;
  const kept = (events as readonly { kind?: unknown; sim_time?: unknown }[]).filter((event) => event.kind !== "rule.fired" || event.sim_time === simTime);
  return { ...reply, events: kept };
}

/** The pace and distance to aim the next leg with, from how far the clock `moved` while the last leg replayed
 * `replayed` ticks, of which it `stepped` in play. A clock that jumped meanwhile says nothing about its pace: the next
 * leg aims at where it landed, as one just opened does, instead of a lead sized by the jump. */
export function legAim(moved: number, stepped: number, replayed: number, distance: number): [pace: number, distance: number] {
  return moved > stepped ? [0, 0] : [moved / Math.max(1, replayed), distance];
}

export interface Handover {
  /** Whether a session is catching up to take over. */
  busy: boolean;
  pause(): void;
  /** The worker playing before this prepared session, to hand over from, or null; call once per prepared session. */
  take(sameProject: boolean): Worker | null;
  /** Keeps the worker playing for the next prepared session to take over, ending it when none does by the next task. */
  keep(engine: Worker): void;
  /** Opens `input` on its own worker and catches it up behind the clock; `ready` gets that worker and its first frame,
   * and ends the one it takes over from. */
  open(input: NonNullable<PreparedInput["input"]>, clock: () => { tick: number; running: boolean }, ready: (worker: Worker, frame: MessageEvent) => void,
    spare?: Worker | null): Worker;
  /** At a step of the clock from `tick`: whether the session caught up took over instead of the step. */
  step(tick: number): boolean;
}

export function useHandover(): Handover {
  const kept = React.useRef<Worker | null>(null), chase = React.useRef<((tick: number) => boolean) | null>(null);
  const rewind = React.useRef<(() => void) | null>(null);
  const [busy, setBusy] = React.useState(false);
  return {
    busy,
    pause() { rewind.current?.(); },
    take(sameProject) {
      const early = kept.current;
      kept.current = null;
      rewind.current = null;
      chase.current = null;
      setBusy(false);
      if (!sameProject) early?.terminate();
      return sameProject ? early : null;
    },
    keep(engine) {
      kept.current = engine;
      setTimeout(() => { if (kept.current === engine) { engine.terminate(); kept.current = null; } });
    },
    open(input, clock, ready, spare) {
      const next = spare ?? openWorldWorker();
      // The frame it waits with and its tick; where its last leg set off, and where the clock stood then.
      let waiting: MessageEvent | null = null, waitsAt: number | null = null, legClock = 0, legFrom = 0, stepped = 0;
      const aim = (pace: number, distance: number): void => {
        const { tick, running } = clock();
        legClock = tick; stepped = 0;
        next.postMessage({ type: "seek", tick: chaseTarget(tick, running, pace, distance), fidelity: "full" });
      };
      const handOver = (event: MessageEvent): void => {
        chase.current = null;
        rewind.current = null;
        setBusy(false);
        ready(next, new MessageEvent("message", { data: ownTickRules(replyOf(event)) }));
      };
      const behind = (at: number): void => {
        const now = clock().tick, [pace, distance] = legAim(now - legClock, stepped, at - legFrom, now - at);
        waitsAt = null; waiting = null; legFrom = at;
        aim(pace, distance);
      };
      next.onmessage = (event: MessageEvent) => {
        const data = replyOf(event);
        if (data.type === "error") { next.terminate(); chase.current = null; setBusy(false); return; }
        if (data.type !== "frame") return;
        // Opening a whole city takes seconds. Pick the first target only when it opens, so the pace
        // measures replay alone. A clock paused at zero already has its frame (a seek would step it).
        if (!data.sought && (clock().tick !== 0 || clock().running)) {
          legFrom = passStart(clock().tick, input.settings);
          aim(0, 0);
          return;
        }
        const at = data.frame.tick, now = clock().tick;
        // Caught up with a clock that stands still: it shows this tick in place of its own.
        if (at === now) handOver(event);
        else if (at < now) behind(at);
        else { waitsAt = at; waiting = event; if (!clock().running) rewind.current?.(); }
      };
      next.onerror = (event) => { event.preventDefault(); next.terminate(); chase.current = null; setBusy(false); };
      chase.current = (tick) => {
        stepped++;
        const move = chaseMove(tick, waitsAt);
        if (move === "behind") behind(waitsAt ?? tick);
        if (move !== "take" || !waiting) return false;
        // The next frame, blended from the clock's last one as any step is.
        handOver(new MessageEvent("message", { data: { ...replyOf(waiting), sought: false } }));
        return true;
      };
      rewind.current = () => {
        if (waitsAt === null) return;
        waitsAt = null; waiting = null;
        next.postMessage({ type: "open", input });
      };
      setBusy(true);
      next.postMessage({ type: "open", input });
      return next;
    },
    step(tick) {
      return chase.current?.(tick) ?? false;
    },
  };
}
