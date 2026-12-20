// The camera locations map: the world's layout from above with a numbered pin at each camera's place, at the
// position the street view draws it. A pin selects its camera. Without a layout the map says so instead of guessing.
import * as React from "react";
import type { Camera, Society } from "@noopolis/model";
import { worldPlan } from "../../worlds/contract/index.ts";
import { turn } from "./camera-model.ts";

export function CameraMap({ project, cameras, selected, onSelect }: { project: Society; cameras: readonly Camera[]; selected: string | null; onSelect(id: string): void }): React.JSX.Element {
  const key = cameras.map((camera) => `${camera.placeId}:${camera.view ?? "overhead"}`).join(",");
  const plan = React.useMemo(() => worldPlan(project, cameras.map((camera) => camera.placeId), Object.fromEntries(cameras.map((camera) => [camera.placeId, camera.view ?? "overhead"]))), [project, key]);
  // The map is stretched to the box it is given (a phone gives it a short one), so a direction is turned by the screen's
  // own scale on each axis, read from the box as drawn.
  const box = React.useRef<HTMLDivElement>(null);
  const [size, setSize] = React.useState<{ w: number; h: number } | null>(null);
  const mapped = plan !== null;
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const read = (): void => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [mapped]);
  if (!plan) return <p className="v33-cam-note" data-map="none">The map appears once the world's layout is ready.</p>;
  const [l, r, b, t] = plan.view;
  const w = Math.max(1, r - l), h = Math.max(1, t - b);
  const at = (x: number, z: number): { left: string; top: string } => ({ left: `${((x - l) / w) * 100}%`, top: `${(1 - (z - b) / h) * 100}%` });
  const d = plan.boxes.filter((box) => box.x1 >= l && box.x0 <= r && box.z1 >= b && box.z0 <= t)
    .map(({ x0, z0, x1, z1 }) => `M${x0 - l} ${t - z1}h${x1 - x0}v${z1 - z0}h${x0 - x1}z`).join("");
  const footprints = plan.footprints.map((ring) => "M" + ring.map(([x, z]) => `${x - l} ${t - z}`).join("L") + "Z").join("");
  const outlines = plan.districts.map((area) => "M" + area.ring.map(([x, z]) => `${x - l} ${t - z}`).join("L") + "Z").join("");
  const named = plan.districts.filter((area) => area.at[0] >= l && area.at[0] <= r && area.at[1] >= b && area.at[1] <= t);
  return (
    <div ref={box} className="v33-cam-map" data-map="plan" data-span={`${Math.round(w)} ${Math.round(h)}`} style={{ aspectRatio: `${w} / ${h}` }}>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true"><path d={outlines} className="v33-cam-map-district" /><path d={d} className="v33-cam-map-block" /><path d={footprints} className="v33-cam-map-building" data-footprints={plan.footprints.length} /></svg>
      {named.map((area) => <span key={area.id} className="v33-cam-map-name" data-district={area.id} style={at(area.at[0], area.at[1])}>{area.name}</span>)}
      {cameras.map((camera, index) => {
        const mark = plan.marks.find((entry) => entry.id === camera.placeId);
        if (!mark) return null;
        return (
          <React.Fragment key={camera.id}>
          {mark.facing && <span className="v33-cam-cone" data-cone={camera.id} data-active={camera.active} data-facing={mark.facing.map((n) => n.toFixed(2)).join(" ")}
            data-angle={(turn(mark.facing, size, w, h) * 180 / Math.PI).toFixed(1)} style={{ ...at(mark.x, mark.z), rotate: `${turn(mark.facing, size, w, h)}rad` }} />}
          <button type="button" className="v33-cam-pin" data-pin={camera.id} data-active={camera.active} aria-pressed={selected === camera.id}
            aria-label={`${index + 1}, ${camera.name}`} style={at(mark.x, mark.z)} onClick={() => onSelect(camera.id)}>{index + 1}</button>
          </React.Fragment>
        );
      })}
    </div>
  );
}
