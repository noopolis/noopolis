// Traffic poses are in world coordinates. During a touch drag the new camera can draw them
// again, while the simulation and its clock keep running. Always refresh on release.
import { qualityChoice } from "../../../core/index.ts";
import { automaticPhone } from "../../../shared/three/index.ts";
import type { DrawnTraffic, StreetLive } from "./street-live.ts";

export function dragTraffic(live: Pick<StreetLive, "traffic">, space: HTMLElement | null, signal: AbortSignal,
  repaint: () => void): StreetLive["traffic"] {
  if (!space || !globalThis.navigator?.maxTouchPoints) return live.traffic.bind(live);
  let until = 0, sampled = 0, scale = 0, last: DrawnTraffic | undefined;
  let selection: string | null | undefined, station: boolean | undefined;
  const opts = { signal, capture: true, passive: true };
  space.addEventListener("pointermove", e => {
    if (e.pointerType === "touch") until = performance.now() + 100;
  }, opts);
  const end = (): void => {
    until = 0;
    if (last) { last = undefined; repaint(); }
  };
  space.addEventListener("pointerup", end, opts);
  space.addEventListener("pointercancel", end, opts);
  return (cut, camera, selected, stands, again) => {
    const now = performance.now();
    if (now >= until || cut || camera.perspective?.viewer || !automaticPhone() || qualityChoice() !== "auto") {
      last = undefined;
      return live.traffic(cut, camera, selected, stands, again);
    }
    if (last && now - sampled < 100 && selected === selection && station === stands
      && camera.scale > scale * .85 && camera.scale < scale * 1.15) {
      repaint();
      return last;
    }
    sampled = now;
    scale = camera.scale;
    selection = selected;
    station = stands;
    return last = live.traffic(cut, camera, selected, stands, again);
  };
}
