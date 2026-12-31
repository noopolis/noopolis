// A local, opt-in field check. Only the camera moves. Leave the live session and clock alone.
import { CITY_UNIT } from "@noopolis/model";
import type { GpuMemory } from "../../../shared/three/index.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import type { ActorPose } from "./street-view-types.ts";

export function percentile(values: number[], fraction: number): number {
  return values.sort((a, b) => a - b)[Math.ceil(values.length * fraction) - 1] ?? 0;
}

function loaded(): string {
  const entries = [...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource")] as PerformanceResourceTiming[];
  return (entries.reduce((bytes, entry) => bytes + (entry.encodedBodySize || 0), 0) / 1e6).toFixed(2);
}

function stats(gpu: GpuMemory | null, gaps: number[], calls: number[], tris: number[]): string {
  const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
  const ms = (p: number) => percentile(gaps, p).toFixed(1);
  return `${ms(.5)}/${ms(.95)} ms   ${loaded()} MB   ${heap ? Math.round(heap / 1e6) : "?"} MB JS\n`
    + `${percentile(calls, .5)} draws   ${Math.round(percentile(tris, .5) / 1000)}k tris   ${gpu?.textures ?? "?"} tex   ${gpu?.geometries ?? "?"} geo`;
}

export async function zoomStats(pane: HTMLElement, people: readonly { id: string }[], buildings: ReadonlyMap<string, StreetBuilding>,
  pose: (id: string) => ActorPose | undefined, memory: () => GpuMemory | null, first: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  const panel = document.createElement("pre");
  panel.dataset["zoomStats"] = "running";
  panel.style.cssText = "position:fixed;inset:env(safe-area-inset-top) 0 auto;z-index:10000;margin:0;padding:10px;overflow:auto;max-height:80vh;background:#142028eb;color:#fff;font:12px/1.35 monospace;white-space:pre-wrap";
  const lines = [`First frame ${Math.round(first)} ms   ${innerWidth}x${innerHeight} @${devicePixelRatio}\np50/p95   download   heap  (? unavailable)`];
  panel.textContent = lines[0] + "\nFinding a resident...";
  document.body.append(panel);
  signal.addEventListener("abort", () => panel.remove(), { once: true });
  const frame = () => new Promise<number>(resolve => requestAnimationFrame(resolve));
  const visit = (id: string | null) => pane.dispatchEvent(new CustomEvent("noopolis-visit-place", { detail: { id } }));
  const resident = () => {
    for (const person of people) {
      const spot = pose(person.id);
      if (!spot?.at || spot.offstage || !spot.inside) continue;
      const place = buildings.get(spot.inside.id);
      if (place) return { place, spot, id: person.id };
    }
    return undefined;
  };
  const end = performance.now() + 15000;
  while (!signal.aborted && !resident() && performance.now() < end) await frame();
  if (signal.aborted) return;
  const home = resident();
  const building = home?.place ?? buildings.values().next().value;
  if (!building) {
    panel.textContent += "\nNo building available on this map.";
    return;
  }
  pane.querySelector<HTMLElement>('.street-focus-lock[data-locked="true"]')?.click();
  visit(null);
  const [x, y, z] = building.entrance, yaw = Math.atan2(x - building.x, z - building.z);
  const sample = async (label: string, view: () => object) => {
    if (signal.aborted) return;
    panel.textContent = [...lines, "Measuring " + label + "..."].join("\n\n");
    const gaps: number[] = [], calls: number[] = [], tris: number[] = [];
    const settle = performance.now() + 15000;
    window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: view() }));
    while (!signal.aborted && Number(pane.dataset["mapTilesPending"]) > 0 && performance.now() < settle) await frame();
    let last = 0;
    for (let i = 0; i < 52; i++) {
      const now = await frame();
      if (signal.aborted) return;
      window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: view() }));
      if (i >= 7) {
        const gpu = memory();
        gaps.push(now - last);
        calls.push(gpu?.calls ?? 0);
        tris.push(gpu?.triangles ?? 0);
      }
      last = now;
    }
    lines.push(label + "  " + stats(memory(), gaps, calls, tris));
  };
  await sample("City", () => ({ cityAnchor: null, zoom: .16, tilt: .72, yaw: 0 }));
  await sample("District", () => ({ cityAnchor: building.entrance, zoom: 2, tilt: .67, yaw }));
  await sample("Block", () => ({ cityAnchor: [x + Math.sin(yaw) * 19, y + 13, z + Math.cos(yaw) * 19], yaw, tilt: .47, zoom: 56, captureFov: 55 }));
  await sample("Street", () => ({ cityAnchor: [x + Math.sin(yaw) * 3.2, y + 1.6 / CITY_UNIT, z + Math.cos(yaw) * 3.2], yaw, tilt: -.06, zoom: 56, captureFov: 55 }));
  if (signal.aborted) return;
  if (home) {
    visit(home.place.id);
    const until = performance.now() + 7000;
    while (!signal.aborted && !pane.dataset["cutaway"] && performance.now() < until) await frame();
    if (signal.aborted) return;
    const floor = pane.querySelector<HTMLSelectElement>(".floor-landing select");
    if (floor && home.spot.inside && [...floor.options].some(o => Number(o.value) === home.spot.inside?.floor)) {
      floor.value = String(home.spot.inside.floor);
      floor.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const lens = (face: boolean) => {
      const spot = pose(home.id) ?? home.spot;
      const [a = 0, b = 0, c = 0] = spot.at ?? home.spot.at!;
      const scale = spot.interiorScale ?? spot.scale ?? 1 / CITY_UNIT;
      const angle = Math.PI / 2 - (spot.heading ?? 0) + .18, d = (face ? .93 : 2.2) * scale;
      return { cityAnchor: [a + Math.sin(angle) * d, b + (spot.posture === "seated" ? 1.1 : 1.49) * scale, c + Math.cos(angle) * d],
        yaw: angle, tilt: face ? .07 : .27, zoom: 56, captureFov: face ? 54 : 67 };
    };
    if (pane.dataset["cutaway"]) {
      await sample("Room", () => lens(false));
      await sample("Face", () => lens(true));
    } else lines.push("No open floor for this resident.");
  } else lines.push("No resident indoors.");
  panel.textContent = [...lines, "Done. Tap to close."].join("\n\n");
  panel.dataset["zoomStats"] = "done";
  panel.addEventListener("click", () => panel.remove(), { once: true, signal });
}
