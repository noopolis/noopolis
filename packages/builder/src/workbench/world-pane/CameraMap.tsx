// The camera locations map: the world's layout from above with a numbered pin at each camera's place, at the
// position the street view draws it. A pin selects its camera. Without a layout the map says so instead of guessing.
import * as React from "react";
import type { Camera, Society } from "@noopolis/model";
import { worldPlan } from "../../worlds/contract/index.ts";

export function CameraMap({ project, cameras, selected, onSelect }: { project: Society; cameras: readonly Camera[]; selected: string | null; onSelect(id: string): void }): React.JSX.Element {
  const key = cameras.map((camera) => camera.placeId).join(",");
  const plan = React.useMemo(() => worldPlan(project, cameras.map((camera) => camera.placeId)), [project, key]);
  if (!plan) return <p className="v33-cam-note" data-map="none">The map appears once the world's layout is ready.</p>;
  // Frame the cameras with room around them, not the whole city, so the pins and the buildings near them read.
  const xs = plan.marks.map((mark) => mark.x), zs = plan.marks.map((mark) => mark.z);
  const spanX = Math.max(...xs, 0) - Math.min(...xs, 0), spanZ = Math.max(...zs, 0) - Math.min(...zs, 0);
  const pad = Math.max(60, Math.max(spanX, spanZ) * 0.3);
  const [bl, br, bb, bt] = plan.bounds;
  const l = Math.max(bl, (xs.length ? Math.min(...xs) : bl) - pad), r = Math.min(br, (xs.length ? Math.max(...xs) : br) + pad);
  const b = Math.max(bb, (zs.length ? Math.min(...zs) : bb) - pad), t = Math.min(bt, (zs.length ? Math.max(...zs) : bt) + pad);
  const w = Math.max(1, r - l), h = Math.max(1, t - b);
  const at = (x: number, z: number): { left: string; top: string } => ({ left: `${((x - l) / w) * 100}%`, top: `${(1 - (z - b) / h) * 100}%` });
  const d = plan.boxes.filter((box) => box.x1 >= l && box.x0 <= r && box.z1 >= b && box.z0 <= t)
    .map(({ x0, z0, x1, z1 }) => `M${x0 - l} ${t - z1}h${x1 - x0}v${z1 - z0}h${x0 - x1}z`).join("");
  const outlines = plan.districts.map((area) => "M" + area.ring.map(([x, z]) => `${x - l} ${t - z}`).join("L") + "Z").join("");
  const named = plan.districts.filter((area) => area.at[0] >= l && area.at[0] <= r && area.at[1] >= b && area.at[1] <= t);
  return (
    <div className="v33-cam-map" data-map="plan" style={{ aspectRatio: `${w} / ${h}` }}>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true"><path d={outlines} className="v33-cam-map-district" /><path d={d} className="v33-cam-map-block" /></svg>
      {named.map((area) => <span key={area.id} className="v33-cam-map-name" data-district={area.id} style={at(area.at[0], area.at[1])}>{area.name}</span>)}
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
