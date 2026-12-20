// The feed page's picture and its angle: overhead (the default) or eye level at the front desk. The designer picks it;
// a place with no front desk and plant says so and keeps the overhead picture.
import * as React from "react";
import { setCameraView, type Camera, type CameraRoleId, type CameraService, type Society } from "@noopolis/model";
import type { ProjectChange } from "../shared/index.ts";
import { CameraFeed } from "./CameraFeed.tsx";

const ANGLES = [["overhead", "Overhead"], ["desk", "Eye level"]] as const;

function hint(camera: Camera, seen: boolean | null): string {
  if (camera.view !== "desk") return "";
  if (!camera.active) return "Eye level shows when the camera is on, if the place has a front desk and a plant.";
  return seen === false ? "This place has no front desk and plant, so the overhead view is shown." : "";
}

export function CameraAngle({ project, service, camera, role, mayEdit, edit }: { project: Society; service: CameraService; camera: Camera; role: CameraRoleId; mayEdit: boolean; edit(change: ProjectChange): void }): React.JSX.Element {
  const [seen, setSeen] = React.useState<{ key: string; seen: boolean } | null>(null);
  const key = `${camera.id}:${camera.view ?? "overhead"}`;
  const note = hint(camera, seen?.key === key ? seen.seen : null);
  const picked = camera.view ?? "overhead";
  return (
    <>
      <CameraFeed project={project} service={service} camera={camera} role={role} size="big" onEye={(found) => setSeen({ key, seen: found })} />
      <div className="v33-sys-field v33-cam-angle" role="radiogroup" aria-label="Camera angle" data-sys-field="angle">
        <small>Angle</small>
        <span>
          {ANGLES.map(([id, name]) => (
            <button key={id} type="button" role="radio" aria-checked={picked === id} data-angle={id} disabled={!mayEdit}
              onClick={() => { if (picked !== id) edit((s) => { setCameraView(s, camera.id, id); return id === "desk" ? "Eye level angle." : "Overhead angle."; }); }}>{name}</button>
          ))}
        </span>
      </div>
      {note && <small className="v33-cam-hint" data-hint="angle">{note}</small>}
    </>
  );
}
