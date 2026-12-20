// The camera locations map: the world's layout from above with a numbered pin at each camera's place, at the
// position the street view draws it. A pin selects its camera. Without a layout the map says so instead of guessing.
import * as React from "react";
import type { Camera, Society } from "@noopolis/model";
import { worldPlan } from "../../worlds/contract/index.ts";

export function CameraMap({ project, cameras, selected, onSelect }: { project: Society; cameras: readonly Camera[]; selected: string | null; onSelect(id: string): void }): React.JSX.Element {
  const key = cameras.map((camera) => camera.placeId).join(",");
  const plan = React.useMemo(() => worldPlan(project, cameras.map((camera) => camera.placeId)), [project, key]);
  if (!plan) return <p className="v33-cam-note" data-map="none">The map appears once the world's layout is ready.</p>;
  const [l, r, b, t] = plan.bounds, w = Math.max(1, r - l), h = Math.max(1, t - b);
  const at = (x: number, z: number): { left: string; top: string } => ({ left: `${((x - l) / w) * 100}%`, top: `${(1 - (z - b) / h) * 100}%` });
  const d = plan.boxes.map(({ x0, z0, x1, z1 }) => `M${x0 - l} ${t - z1}h${x1 - x0}v${z1 - z0}h${x0 - x1}z`).join("");
  return (
    <div className="v33-cam-map" data-map="plan" style={{ aspectRatio: `${w} / ${h}` }}>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true"><path d={d} className="v33-cam-map-block" /></svg>
      {cameras.map((camera, index) => {
        const mark = plan.marks.find((entry) => entry.id === camera.placeId);
        if (!mark) return null;
        return (
          <button key={camera.id} type="button" className="v33-cam-pin" data-pin={camera.id} data-active={camera.active} aria-pressed={selected === camera.id}
            aria-label={`${index + 1}, ${camera.name}`} style={at(mark.x, mark.z)} onClick={() => onSelect(camera.id)}>{index + 1}</button>
        );
      })}
    </div>
  );
}
