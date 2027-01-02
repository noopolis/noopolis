import type { AxisView } from "../../../shared/layout/index.ts";
import { openingRenderDetails, type CityMap } from "../layout/city-map-data.ts";
import type { OpeningCityDetail, OpeningDetailDirection } from "../layout/city-opening-details.ts";

type NextPart = OpeningDetailDirection | "outer";
const ring: readonly OpeningDetailDirection[] = ["near", "right", "far", "left"];

function direction(first: AxisView, next: AxisView): OpeningDetailDirection | undefined {
  const x = (first.ox - next.ox) / next.w, y = (first.oy - next.oy) / next.h;
  if (Math.max(Math.abs(x), Math.abs(y)) < .04) return;
  return Math.abs(x) >= Math.abs(y) ? (x < 0 ? "left" : "right") : (y < 0 ? "far" : "near");
}

export type OpeningDetailView = (view: AxisView, usable: boolean, redraw: () => void, signal: AbortSignal) => void;

export function openingCityDetailView(map: CityMap, apply: (next: CityMap, complete: boolean) => void): OpeningDetailView | undefined {
  const detail = openingRenderDetails(map);
  if (!detail) return;
  const { stream, decode } = detail;
  let first: AxisView | undefined, wanted: OpeningDetailDirection | undefined;
  let queued = false, desired = 0, applied = 0, pending = 0, applying = false;
  const asked = new Set<NextPart>(), retried = new Set<NextPart>(), received = new Map<NextPart, OpeningCityDetail>();

  async function fill(signal: AbortSignal, redraw: () => void): Promise<void> {
    desired = received.size;
    if (applying) return;
    applying = true;
    try {
      while (applied < desired && !signal.aborted) {
        const batch = [...received.values()];
        const next = await decode(batch, signal);
        if (!next || signal.aborted) break;
        apply(next, batch.length === ring.length + 1);
        applied = batch.length;
        redraw();
      }
    } finally { applying = false; }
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
    void stream.load(part).then((page) => {
      if (signal.aborted) return;
      received.set(part, page);
      // A drag needs its neighboring detail now. Without a drag, apply the background pages together.
      if (part === wanted || received.size === ring.length + 1) void fill(signal, redraw).catch(() => {});
    }).catch(() => {
      if (!retried.has(part)) { retried.add(part); asked.delete(part); }
    }).finally(() => {
      pending--;
      next(signal, redraw);
    });
  }

  return (view, usable, redraw, signal) => {
    if (!first && !usable) return;
    first ??= view;
    const side = direction(first, view);
    if (side && side !== wanted) {
      wanted = side;
      if (received.has(side)) void fill(signal, redraw).catch(() => {});
      else if ((queued || usable) && pending < 2 && !asked.has(side)) request(side, signal, redraw);
    }
    if (!usable || queued) return;
    queued = true;
    // Give a touch just after reveal a chance to select the first neighbor.
    setTimeout(() => {
      next(signal, redraw);
    }, 140);
  };
}
