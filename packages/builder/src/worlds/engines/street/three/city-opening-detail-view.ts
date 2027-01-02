import { WORLD_FIRST_VIEW_READY_EVENT } from "../../../core/index.ts";
import type { AxisView } from "../../../shared/layout/index.ts";
import { openingRenderDetails, type CityMap, type MapBuilding } from "../layout/city-map-data.ts";
import type { OpeningCityDetail, OpeningDetailDirection } from "../layout/city-opening-details.ts";

type NextPart = OpeningDetailDirection | "outer";
const TILE_PROGRESS_GRACE_MS = 1_500;
const ring: readonly OpeningDetailDirection[] = ["near", "right", "far", "left"];

function direction(first: AxisView, next: AxisView): OpeningDetailDirection | undefined {
  const x = (first.ox - next.ox) / next.w, y = (first.oy - next.oy) / next.h;
  if (Math.max(Math.abs(x), Math.abs(y)) < .04) return;
  return Math.abs(x) >= Math.abs(y) ? (x < 0 ? "left" : "right") : (y < 0 ? "far" : "near");
}

export type OpeningDetailView = (view: AxisView, usable: boolean, redraw: () => void, signal: AbortSignal, space: HTMLElement | null) => void;

export function openingCityDetailView(map: CityMap,
  apply: (next: CityMap, parts: number, signal: AbortSignal) => Promise<void>,
  partial: (buildings: readonly MapBuilding[], drawn: () => void) => void,
): OpeningDetailView | undefined {
  const detail = openingRenderDetails(map);
  if (!detail) return;
  const { stream, decode, roofs } = detail;
  let first: AxisView | undefined, current: AxisView, wanted: OpeningDetailDirection | undefined;
  let bound = false, ready = false, lowPriority = false, pending = 0, completing = false;
  let roofWork = Promise.resolve(), drawn = false;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let finishTimer: ReturnType<typeof setTimeout> | undefined;
  let stopWaiting: (() => void) | undefined;
  let touch: { id: number; x: number; y: number } | undefined;
  const asked = new Set<NextPart>(), retried = new Set<NextPart>(), received = new Map<NextPart, OpeningCityDetail>();

  function complete(signal: AbortSignal, redraw: () => void, offscreen = false): void {
    if (completing || signal.aborted || received.size !== ring.length + 1) return;
    // Do not replace the backdrop while the dragged view still builds its first new roof.
    if (wanted && !drawn && !offscreen) {
      finishTimer ??= setTimeout(() => complete(signal, redraw, true), 4_000);
      return;
    }
    clearTimeout(finishTimer);
    completing = true;
    void roofWork.then(async () => {
      const next = await decode([...received.values()], signal);
      if (!next || signal.aborted) return;
      await apply(next, received.size, signal);
      redraw();
    }).catch(() => { completing = false; });
  }

  function extendRoofs(page: OpeningCityDetail, signal: AbortSignal, redraw: () => void): void {
    roofWork = roofWork.then(async () => {
      if (signal.aborted) return;
      const buildings = await roofs(page.roofs, signal);
      if (signal.aborted) return;
      partial(buildings, () => {
        drawn = true;
        complete(signal, redraw);
      });
      redraw();
    }).catch(() => {});
  }

  function order(): OpeningDetailDirection[] {
    const index = ring.indexOf(wanted ?? "near");
    return [ring[index]!, ring[(index + 1) % 4]!, ring[(index + 3) % 4]!, ring[(index + 2) % 4]!];
  }

  function next(signal: AbortSignal, redraw: () => void): void {
    if (signal.aborted || pending > 0) return;
    const part = order().find((side) => !asked.has(side)) ?? (!asked.has("outer") ? "outer" : undefined);
    if (part) request(part, signal, redraw);
  }

  function request(part: NextPart, signal: AbortSignal, redraw: () => void): void {
    asked.add(part);
    pending++;
    void stream.load(part, lowPriority ? "low" : undefined).then((page) => {
      if (signal.aborted) return;
      received.set(part, page);
      extendRoofs(page, signal, redraw);
      complete(signal, redraw);
    }).catch(() => {
      if (!retried.has(part)) { retried.add(part); asked.delete(part); }
    }).finally(() => {
      pending--;
      next(signal, redraw);
    });
  }

  function prefer(side: OpeningDetailDirection, signal: AbortSignal, redraw: () => void): void {
    if (wanted === side) return;
    wanted = side;
    if (!ready || signal.aborted) return;
    clearTimeout(idle);
    if (pending < 2 && !asked.has(side)) request(side, signal, redraw);
  }

  function schedule(signal: AbortSignal, redraw: () => void): void {
    if (idle || !ready || touch || asked.size || signal.aborted) return;
    idle = setTimeout(() => { idle = undefined; next(signal, redraw); }, 600);
  }

  function open(view: AxisView, signal: AbortSignal, redraw: () => void): void {
    if (first || signal.aborted) return;
    stopWaiting?.();
    first = view;
    ready = true;
    if (wanted) next(signal, redraw);
    schedule(signal, redraw);
  }

  function waitForTileProgress(pane: HTMLElement, signal: AbortSignal, redraw: () => void): void {
    if (ready || signal.aborted) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let mostTiles = 0, fewestPending = Infinity;
    const check = (): void => {
      const tiles = Number(pane.dataset["mapTiles"] ?? 0), pending = Number(pane.dataset["mapTilesPending"] ?? 0);
      if (timer !== undefined && tiles <= mostTiles && pending >= fewestPending) return;
      mostTiles = Math.max(mostTiles, tiles);
      fewestPending = Math.min(fewestPending, pending);
      clearTimeout(timer);
      timer = setTimeout(() => {
        lowPriority = true;
        open(current, signal, redraw);
      }, TILE_PROGRESS_GRACE_MS);
    };
    const observer = new MutationObserver(check);
    observer.observe(pane, { attributes: true, attributeFilter: ["data-map-tiles", "data-map-tiles-pending"] });
    stopWaiting = () => { observer.disconnect(); clearTimeout(timer); };
    check();
  }

  return (view, usable, redraw, signal, space) => {
    current = view;
    if (!bound && space) {
      bound = true;
      const pane = space.closest<HTMLElement>(".orbit-pane");
      pane?.addEventListener(WORLD_FIRST_VIEW_READY_EVENT, () => waitForTileProgress(pane, signal, redraw), { once: true, signal });
      space.addEventListener("pointerdown", (event) => {
        if (!event.isPrimary || event.button !== 0) return;
        touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
        clearTimeout(idle);
        idle = undefined;
      }, { signal, passive: true });
      space.addEventListener("pointermove", (event) => {
        if (touch?.id !== event.pointerId) return;
        const x = touch.x - event.clientX, y = touch.y - event.clientY;
        if (Math.max(Math.abs(x), Math.abs(y)) < 8) return;
        prefer(Math.abs(x) >= Math.abs(y) ? (x < 0 ? "left" : "right") : (y < 0 ? "far" : "near"), signal, redraw);
      }, { signal, passive: true });
      for (const kind of ["pointerup", "pointercancel", "lostpointercapture"]) {
        space.addEventListener(kind, () => { touch = undefined; schedule(signal, redraw); }, { signal, passive: true });
      }
      signal.addEventListener("abort", () => {
        clearTimeout(idle);
        clearTimeout(finishTimer);
        stopWaiting?.();
      }, { once: true });
    }
    if (usable) { lowPriority = false; open(view, signal, redraw); }
    const side = first && !touch ? direction(first, view) : undefined;
    if (side) prefer(side, signal, redraw);
    schedule(signal, redraw);
  };
}
