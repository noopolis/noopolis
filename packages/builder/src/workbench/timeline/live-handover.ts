// A session that takes over from the one playing, after an edit or once the crowd is in, never stops the clock. It
// opens on a worker of its own and catches up behind the live session, which keeps playing: from the start of the
// clock's pass (an open-ended run's earlier days leave nothing behind), it steps every tick in full (a coarse jump skips departures, so anyone due to leave before the edit would stay home) to a tick a little
// ahead of the clock, waits there, and takes over when the clock reaches the tick before. Known practice: a hot
// standby that replays the log in the background before the switchover.
import * as React from "react";
import { openWorldWorker, passStart } from "../../simulation/live/index.ts";
import { replyOf, type PreparedInput } from "./live-log.ts";
import { editLeg, type PlayedEdit } from "./session-resume.ts";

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

/** The pace and distance to aim the next leg with, from how far the clock `moved` while the last leg replayed
 * `replayed` ticks, of which it `stepped` in play. A clock that jumped meanwhile says nothing about its pace: the next
 * leg aims at where it landed, as one just opened does, instead of a lead sized by the jump. */
export function legAim(moved: number, stepped: number, replayed: number, distance: number): [pace: number, distance: number] {
  return moved > stepped ? [0, 0] : [moved / Math.max(1, replayed), distance];
}

/** Where a session whose crowd comes in at `crowdFrom` waits for the clock: there, so the slow first ticks of that crowd
 * are played before the clock needs them, unless the clock comes later or stands still. */
export const crowdTarget = (target: number, running: boolean, crowdFrom = 0): number => running ? Math.max(target, crowdFrom) : target;

/** What the session catching up on needs from the one playing. */
export interface PlayedClock {
  tick: number;
  running: boolean;
  stepMs?: number | undefined;
  /** What was done to the world playing, for the session catching up to do at the same ticks. Jumps are left out: it
   * steps every tick. */
  edits: readonly PlayedEdit[];
}

// How far the clock goes while a session steps one tick before that session, sent twice its gap ahead, falls further behind.
const TOO_SLOW = 0.6;
// The pace to expect of a session whose crowd has just come in: a low one, as its next leg measures it.
const OPENED = 0.1;

export interface Handover {
  /** Whether a session is catching up to take over. */
  busy: boolean;
  pause(): void;
  /** The worker playing before this prepared session, to hand over from, or null; call once per prepared session. */
  take(sameProject: boolean): Worker | null;
  /** Keeps the worker playing for the next prepared session to take over, ending it when none does by the next task. */
  keep(engine: Worker): void;
  /** Opens `input` on its own worker and catches it up behind the clock; `ready` gets that worker and its first frame,
   * and ends the one it takes over from. `missed` is told when the crowd's tick does not fit the clock any more. */
  open(input: NonNullable<PreparedInput["input"]>, clock: () => PlayedClock, ready: (worker: Worker, frame: MessageEvent) => void,
    spare?: Worker | null, missed?: () => void): Worker;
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
    open(input, clock, ready, spare, missed) {
      const next = spare ?? openWorldWorker(), { crowdFrom = 0 } = input.settings;
      // The frame it waits with and its tick; where its last leg set off, and where the clock stood then.
      let waiting: MessageEvent | null = null, waitsAt: number | null = null, legClock = 0, legFrom = 0, stepped = 0;
      // The tick this leg goes to, how many of the edits it has done, and the last frame it landed on.
      let goal = 0, done = 0, landed: MessageEvent | null = null;
      const stop = (): void => { next.terminate(); chase.current = null; rewind.current = null; setBusy(false); };
      const reopen = (): void => {
        waitsAt = null; waiting = null; done = 0;
        next.postMessage({ type: "open", input });
      };
      // Whether something was done to the world playing at a tick this one is already past: it starts over, and does it there.
      const overtook = (at: number): boolean => {
        const { edits } = clock(), from = passStart(goal, input.settings);
        return done > edits.length || edits.slice(done).some((edit) => edit.at < at && edit.at >= from);
      };
      const advance = (at: number): void => {
        if (overtook(at)) return reopen();
        const leg = editLeg(clock().edits, done, at, goal, passStart(goal, input.settings));
        done = leg.done;
        for (const message of leg.send) next.postMessage(message);
        if (at === goal) settle(at);
      };
      const aim = (at: number, pace: number, distance: number): void => {
        const { tick, running, stepMs = 0 } = clock();
        const advancing = running && stepMs <= 1000;
        // Paused before its crowd comes in: that crowd would only come with Play. One for this very tick comes at once.
        if (missed && !advancing && tick < crowdFrom) { stop(); return missed(); }
        legClock = tick; stepped = 0;
        goal = crowdTarget(chaseTarget(tick, advancing, pace, distance), advancing, crowdFrom);
        advance(at);
      };
      const handOver = (event: MessageEvent): void => {
        chase.current = null;
        rewind.current = null;
        setBusy(false);
        ready(next, event);
      };
      const behind = (at: number): void => {
        const now = clock().tick, [pace, distance] = legAim(now - legClock, stepped, at - legFrom, now - at);
        // The leg its crowd came in on tells how long a crowd takes to open, not how fast this one plays.
        const opened = legFrom === 0 || (legFrom < crowdFrom && at >= crowdFrom);
        // Its crowd is in and it is hardly faster than the clock: this machine never catches up. A later crowd does.
        if (missed && crowdFrom && legFrom >= crowdFrom && pace > TOO_SLOW && clock().running) { stop(); return missed(); }
        waitsAt = null; waiting = null; legFrom = at;
        aim(at, opened ? Math.min(pace, OPENED) : pace, distance);
      };
      const settle = (at: number): void => {
        const now = clock().tick;
        // Caught up with a clock that stands still: it shows this tick in place of its own.
        if (at === now) handOver(landed!);
        else if (at < now) behind(at);
        else { waitsAt = at; waiting = landed; if (!clock().running || (clock().stepMs ?? 0) > 1000) rewind.current?.(); }
      };
      next.onmessage = (event: MessageEvent) => {
        const data = replyOf(event);
        if (data.type === "error") return stop();
        if (data.type !== "frame") return;
        const at = data.frame.tick;
        landed = event;
        // Opening a whole city takes seconds. Pick the first target only when it opens, so the pace
        // measures replay alone. A clock paused at zero already has its frame (a seek would step it).
        if (!data.sought && (clock().tick !== 0 || clock().running)) {
          legFrom = passStart(clock().tick, input.settings);
          return aim(at, 0, 0);
        }
        // Stopped on the way for something done to the world playing.
        if (data.sought && at < goal) return advance(at);
        settle(at);
      };
      next.onerror = (event) => { event.preventDefault(); stop(); };
      chase.current = (tick) => {
        stepped++;
        if (waitsAt !== null && overtook(waitsAt)) { reopen(); return false; }
        const move = chaseMove(tick, waitsAt);
        if (move === "behind") behind(waitsAt ?? tick);
        if (move !== "take" || !waiting) return false;
        // The next frame, blended from the clock's last one as any step is.
        handOver(new MessageEvent("message", { data: { ...replyOf(waiting), sought: false } }));
        return true;
      };
      rewind.current = () => { if (waitsAt !== null) reopen(); };
      setBusy(true);
      next.postMessage({ type: "open", input });
      return next;
    },
    step(tick) {
      return chase.current?.(tick) ?? false;
    },
  };
}
