import { frameWork, qualityChoice } from "../../../core/index.ts";
import { automaticPhone, type OpeningTileMode, type TileSource, type TileStats } from "../../../shared/three/index.ts";
import type { DrawnTraffic } from "./street-walkers.ts";

const empty: DrawnTraffic = { items: [], crowd: [], dots: null, drawnWalkers: 0, drawnDots: 0, drawnRobots: 0 };
const automaticTouch = (): boolean => !!globalThis.navigator?.maxTouchPoints && automaticPhone() && qualityChoice() === "auto";

export class OpeningTrafficCadence {
  private latest: DrawnTraffic = empty;
  private stamp: number | undefined;
  private frames = 0;

  draw(priority: boolean, stamp: number, draw: () => DrawnTraffic | undefined): DrawnTraffic | undefined {
    if (!priority) {
      this.frames = 0;
      this.stamp = undefined;
      const next = draw();
      if (next) this.latest = next;
      return next;
    }
    if (stamp !== this.stamp) {
      this.stamp = stamp;
      if (this.frames++ % 3 === 0) this.latest = draw() ?? this.latest;
    }
    return this.latest;
  }
}

export function openingTileTraffic(eligible: boolean, signal: AbortSignal) {
  const cadence = new OpeningTrafficCadence(), fingers = new Set<number>();
  let complete = !eligible, treesComplete = !eligible;
  if (eligible) {
    const options = { capture: true, passive: true, signal };
    document.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "touch") fingers.add(event.pointerId);
    }, options);
    const release = (event: PointerEvent): void => { fingers.delete(event.pointerId); };
    document.addEventListener("pointerup", release, options);
    document.addEventListener("pointercancel", release, options);
  }
  return {
    mode(cameraMoved: boolean): OpeningTileMode | undefined {
      if (complete) return;
      return automaticTouch() && !fingers.size && !cameraMoved ? "prioritize" : "track";
    },
    draw(mode: OpeningTileMode | undefined, draw: () => DrawnTraffic | undefined): DrawnTraffic | undefined {
      return cadence.draw(mode === "prioritize", Number(document.timeline.currentTime ?? performance.now()), draw);
    },
    report(pane: Pick<HTMLElement, "setAttribute" | "toggleAttribute">, stats: TileStats): void {
      if (stats.visiblePending === false) complete = true;
      if (!eligible || treesComplete) return;
      pane.toggleAttribute("data-map-visible-complete", complete);
      if (complete && (stats.treesPending === false || stats.pending === 0)) {
        treesComplete = true;
        pane.setAttribute("data-map-trees-complete", "");
      }
    },
  };
}

/** Begin the tile index while the first scene's shaders and buffers are being prepared. */
export function primeOpeningTileIndex(source: Pick<TileSource, "prepare"> | undefined): (() => void) | undefined {
  const prepare = source?.prepare?.bind(source);
  if (!prepare || !automaticTouch() || typeof requestAnimationFrame !== "function") return;
  let frame = requestAnimationFrame(step);
  function step(): void {
    const done = frameWork("openingTiles", (ms) => {
      const until = performance.now() + ms;
      while (performance.now() < until) if (prepare?.()) return true;
      return false;
    });
    if (!done) frame = requestAnimationFrame(step);
  }
  return () => cancelAnimationFrame(frame);
}
