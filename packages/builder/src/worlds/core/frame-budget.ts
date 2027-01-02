// One allowance across the main thread. All callbacks for a presented frame see the same document
// timeline timestamp, including multiple repaints, idle callbacks and completions of model downloads.
import { renderLook } from "./look.ts";
import { finishSteps, type WorkSteps } from "./steps.ts";

type Work = "tiles" | "stillTiles" | "bodies" | "labels" | "decode" | "prepare" | "firstFrame" | "phoneOpening" | "houseAtlas" | "openingTiles";
const limits = { tiles: 4, stillTiles: 9, bodies: 3, labels: 2, decode: 4, prepare: 4, firstFrame: 8, phoneOpening: 8, houseAtlas: 3, openingTiles: 18 };
const softwareLimits = { tiles: 250, stillTiles: 250, bodies: 60, labels: 16, decode: 150, prepare: 150, firstFrame: 150, phoneOpening: 150, houseAtlas: 150, openingTiles: 250 };
const SOFTWARE_ROOM = 500, SOFTWARE_ROOM_MAX = 4000;

export class FrameBudget {
  private last = -Infinity;
  private room = 4;
  private spent = 0;
  private reserved = 0;
  private opening = false;
  private software = false;
  private lastGap = 0;
  private pace = 1;
  private readonly used = { tiles: 0, stillTiles: 0, bodies: 0, labels: 0, decode: 0, prepare: 0, firstFrame: 0, phoneOpening: 0, houseAtlas: 0, openingTiles: 0 };

  setSoftware(enabled: boolean): void {
    this.software = enabled;
    if (enabled && this.room < SOFTWARE_ROOM) this.room = SOFTWARE_ROOM;
  }

  // Allow more streaming behind the reduced pixel buffer, less behind an extra full-screen pass.
  begin(stamp: number, look: string): void {
    if (stamp === this.last) return;
    const gap = stamp - this.last, cap = look === "pixel" ? 7 : look === "current" ? 5 : 4;
    // A software frame of a whole city can take many seconds. Give work half of that time, or its tiles need hundreds
    // of frames. The shorter of two gaps counts, so a pause between two draws is not taken for a slow frame.
    const slow = Math.min(gap, this.lastGap) / 2;
    this.lastGap = gap;
    this.pace = this.software ? Math.min(SOFTWARE_ROOM_MAX, Math.max(SOFTWARE_ROOM, slow)) / SOFTWARE_ROOM : 1;
    this.room = this.software
      ? SOFTWARE_ROOM * this.pace
      : Math.min(cap, gap > 150 || gap <= 0 ? 4 : gap > 19 ? Math.max(1, this.room * .55) : this.room + .25);
    this.last = stamp;
    // Tiles run before idle work. During preparation keep 1.25 ms for streaming
    // (half the allowance on busy frames). One quiet frame releases the reservation.
    const streaming = Math.min(1.25, this.room / 2);
    const active = this.software ? softwareLimits : limits;
    this.reserved = this.used.prepare ? Math.min(active.prepare * this.pace, this.room - streaming) : 0;
    this.opening = this.used.phoneOpening > 0;
    this.spent = 0;
    this.used.tiles = this.used.stillTiles = this.used.bodies = this.used.labels = 0;
    this.used.decode = this.used.prepare = this.used.firstFrame = this.used.phoneOpening = this.used.houseAtlas = this.used.openingTiles = 0;
  }

  allowance(work: Work): number {
    const active = this.software ? softwareLimits : limits;
    // The opening map often spends the entire shared allowance on tiles. Give the first
    // resident floors one bounded slice across all callbacks until the city can go live.
    if (!this.software && work === "phoneOpening") return Math.max(0, limits.phoneOpening - this.used.phoneOpening);
    // The full city still waits for the measured wall colors. Let the atlas finish in small slices
    // even while the tile painter uses the ordinary shared allowance.
    if (!this.software && work === "houseAtlas") return Math.max(0, limits.houseAtlas - this.used.houseAtlas);
    const hold = work === "tiles" || work === "stillTiles" ? Math.max(0, this.reserved - this.used.prepare) : 0;
    // While placing residents, finish more of the stationary map per draw. Movement
    // uses the normal tile budget and a frame without opening work clears the boost.
    if (!this.software && work === "stillTiles" && this.opening) return Math.max(0, 14 - this.spent - hold);
    // Once the first simulation frame is waiting, floor placement is on its critical path. It may use up to
    // half a refresh interval, counting all work already charged to this frame.
    // A stationary map may also finish a longer slice, shared across every repaint of the same frame.
    const room = !this.software && (work === "firstFrame" || work === "stillTiles" || work === "openingTiles")
      ? limits[work] : this.room;
    return Math.max(0, Math.min(room - this.spent - hold, active[work] * this.pace - this.used[work]));
  }

  // Reserve one step for queued work even if mandatory layout overran. The exception is per kind,
  // not per file: ten model downloads completing together must not force ten first steps.
  slice(work: Work): number {
    const queued = work === "decode" || work === "prepare" || work === "firstFrame" || work === "phoneOpening";
    return this.allowance(work) || (queued && !this.used[work] ? .01 : 0);
  }

  charge(work: Work, ms: number): void {
    ms = Math.max(.01, ms);
    this.used[work] += ms;
    this.spent += ms;
  }
}

const shared = new FrameBudget();
let stamp: number | undefined;

/** Software WebGL frames run hundreds of milliseconds apart, so widen all per-frame work queues together instead of starving decoders behind tile builds. */
export function setSoftwareFrameBudget(enabled: boolean): void {
  shared.setSoftware(enabled);
}
function current(): FrameBudget | undefined {
  const time = globalThis.document?.timeline?.currentTime;
  if (typeof time !== "number" || globalThis.document.hidden) return;
  if (time !== stamp) {
    stamp = time;
    shared.begin(time, renderLook());
  }
  return shared;
}

// A mandatory first unit may overrun. Charge its actual cost so later work cannot spend that time again.
// Visible labels have to land with the frame. Their layout takes precedence over speculative building.
export function frameWork<T>(work: Work, run: (ms: number) => T): T {
  const budget = current();
  if (!budget) return run(limits[work]);
  const start = performance.now();
  try { return run(budget.slice(work)); }
  finally { budget.charge(work, performance.now() - start); }
}

// A queue of downloads shares one decode allowance. Do not start a second file on an exhausted frame.
// Node and workers have no frame loop. A hidden tab must also be able to finish loading.
export function decodeSteps<T>(steps: WorkSteps<T>): Promise<T>;
export function decodeSteps<T>(steps: WorkSteps<T>, cancelled: () => boolean, work?: "houseAtlas"): Promise<T | undefined>;
export async function decodeSteps<T>(steps: WorkSteps<T>, cancelled?: () => boolean, work: "decode" | "houseAtlas" = "decode"): Promise<T | undefined> {
  if (!current()) return cancelled?.() ? undefined : finishSteps(steps);
  for (;;) {
    if (cancelled?.()) return;
    const next = frameWork(work, ms => {
      if (!ms) return;
      const until = performance.now() + ms;
      let part = steps.next();
      while (!part.done && performance.now() < until) part = steps.next();
      return part;
    });
    if (next?.done) return next.value;
    await new Promise<void>(resolve => {
      const wake = (): void => { clearTimeout(timer); globalThis.cancelAnimationFrame(id); resolve(); };
      const id = globalThis.requestAnimationFrame(wake), timer = globalThis.setTimeout(wake, 100);
    });
  }
}
