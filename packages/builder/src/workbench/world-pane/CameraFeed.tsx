// One simulated camera tile. It is a schematic of the place with the people the live frame puts there, labelled
// simulated. A viewer who cannot watch, or a camera that is off, mounts no frame listener at all.
import * as React from "react";
import { cameraCanView, cameraRoleNames, type Camera, type CameraRoleId, type CameraService, type Society } from "@noopolis/model";
import { CameraView } from "./CameraView.tsx";
import { feedSpot, feedView } from "./camera-model.ts";
import { useLiveFrame } from "./use-live-frame.ts";

export interface CameraFeedProps {
  project: Society;
  service: CameraService;
  camera: Camera;
  role: CameraRoleId;
  size?: "wall" | "big";
  /** Draw the world itself (default) or only the schematic. */
  render?: boolean;
  /** Told once a desk view has looked for its desk and plant: whether the place had them. */
  onEye?: ((seen: boolean) => void) | undefined;
}

function Live({ project, service, camera, role, render = true, onEye }: CameraFeedProps): React.JSX.Element {
  const frame = useLiveFrame(project.id);
  const view = feedView(service, camera, role, frame);
  if (view.kind !== "live") return <span className="v33-cam-note" data-feed-state="waiting">Waiting for the run. Press play.</span>;
  const names = new Map(project.people.map((person) => [person.id, person.name]));
  return (
    <>
      {render && <CameraView project={project} placeId={camera.placeId} look={camera.view} onEye={onEye} label={`${camera.name} simulated camera`} />}
      <svg viewBox="0 0 100 60" preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${camera.name}: ${view.here.length} here`} data-feed-people={view.here.length}>
        <rect x="4" y="6" width="92" height="48" rx="3" className="v33-cam-floor" />
        <path d="M44 54h12" className="v33-cam-door" />
        {view.here.map((id, index) => {
          const spot = feedSpot(id, index);
          return <circle key={id} cx={spot.x} cy={spot.y} r="3.2" className="v33-cam-dot"><title>{names.get(id) ?? id}</title></circle>;
        })}
      </svg>
      <span className="v33-cam-time" aria-hidden="true">{view.time || `Tick ${view.tick}`}</span>
      <span className="v33-cam-note" data-feed-state="live" data-feed-tick={view.tick}>
        {view.here.length} here{view.arriving ? ` · ${view.arriving} arriving` : ""} · Tick {view.tick}{view.time ? ` · ${view.time}` : ""}
      </span>
    </>
  );
}

export function CameraFeed(props: CameraFeedProps): React.JSX.Element {
  const { project, service, camera, role, size = "wall" } = props;
  const place = project.teams.find((team) => team.id === camera.placeId)?.name ?? camera.placeId;
  const state = !cameraCanView(service, role) ? "denied" : camera.active ? "live" : "offline";
  const status = { denied: "No access", live: "Live · Simulated", offline: "Off" }[state];
  return (
    <figure className="v33-cam" data-camera={camera.id} data-feed={state} data-size={size}>
      <div className="v33-cam-picture">
        {state === "live" && <Live {...props} />}
        {state === "offline" && <span className="v33-cam-note" data-feed-state="offline">{size === "big" ? "Inactive" : "Off"}</span>}
        {state === "denied" && <span className="v33-cam-note" data-feed-state="denied">{cameraRoleNames[role]} cannot watch cameras</span>}
        <span className="v33-cam-tag">{camera.name}</span>
      </div>
      {size === "wall" && <figcaption><b>{camera.name}</b><small>{place === camera.name ? "" : `${place} · `}{status} · {cameraRoleNames[role]} view</small></figcaption>}
    </figure>
  );
}
