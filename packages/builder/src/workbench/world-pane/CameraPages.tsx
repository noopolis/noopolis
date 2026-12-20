// The police station pages of the V33 Systems panel (Design-Board v33 station, feeds, placement, access, camera):
// the station's own services, the camera wall, camera locations and who may watch or switch. Edits go through the
// app's project edit path, so they save with the design and apply on the run's next tick.
import * as React from "react";
import {
  addCamera, cameraCanControl, cameraCanView, cameraRoleIds, cameraRoleNames, installCameraService, removeCamera, setCameraActive,
  setDetail, setDuty, setRolePermission, visibleCameras, type Camera, type CameraRoleId, type Society,
} from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import type { ProjectChange } from "../shared/index.ts";
import { CameraFeed } from "./CameraFeed.tsx";
import type { CameraPage } from "./camera-model.ts";

export interface CameraPagesProps {
  project: Society;
  page: CameraPage;
  cameraId: string | null;
  viewer: CameraRoleId;
  setViewer(role: CameraRoleId): void;
  go(page: CameraPage, cameraId?: string): void;
  /** Applies a change to the open project and draws this panel again (the project is edited in place). */
  edit(change: ProjectChange): void;
}

const row = (key: string, label: string, value: string, onClick?: () => void, disabled = false): React.JSX.Element => (
  <button key={key} type="button" className="v33-sys-field" data-sys-field={key} disabled={disabled || !onClick} onClick={onClick}>
    <small>{label}</small><b>{value}</b>{onClick && !disabled && <Icon name="right" />}
  </button>
);

function Viewer({ viewer, setViewer }: Pick<CameraPagesProps, "viewer" | "setViewer">): React.JSX.Element {
  return (
    <div className="v33-cam-roles" role="group" aria-label="Preview as">
      {cameraRoleIds.map((id) => (
        <button key={id} type="button" data-viewer={id} aria-pressed={viewer === id} onClick={() => setViewer(id)}>{cameraRoleNames[id]}</button>
      ))}
    </div>
  );
}

function Setup({ project, edit }: Pick<CameraPagesProps, "project" | "edit">): React.JSX.Element {
  const [place, setPlace] = React.useState(project.teams[0]?.id ?? "");
  return (
    <>
      <label className="v33-sys-field"><small>Station place</small>
        <select aria-label="Station place" value={place} onChange={(event) => setPlace(event.target.value)}>
          {project.teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select>
      </label>
      <button type="button" className="v33-sys-primary" data-action="install-station" disabled={!place}
        onClick={() => edit((s) => { installCameraService(s, place); return "Police station set up."; })}>Set up police station</button>
    </>
  );
}

function Switch({ project, camera, viewer, edit }: Pick<CameraPagesProps, "project" | "edit"> & { camera: Camera; viewer: CameraRoleId }): React.JSX.Element | null {
  const service = project.cameras;
  if (!service) return null;
  if (!cameraCanControl(service, viewer)) return <small className="v33-cam-hint" data-hint="view-only">{cameraRoleNames[viewer]} can view active feeds only.</small>;
  return (
    <button type="button" className="v33-sys-primary" data-action={camera.active ? "deactivate" : "activate"}
      onClick={() => edit((s) => { setCameraActive(s, camera.id, !camera.active, viewer); return camera.active ? "Camera off." : "Camera on."; })}>
      {camera.active ? "Deactivate preview" : "Preview activation"}
    </button>
  );
}

export function CameraPages(props: CameraPagesProps): React.JSX.Element {
  const { project, page, cameraId, viewer, setViewer, go, edit } = props;
  const service = project.cameras;
  if (!service) return <Setup project={project} edit={edit} />;
  const placeName = (id: string): string => project.teams.find((team) => team.id === id)?.name ?? id;
  const seen = visibleCameras(service, viewer);
  const live = service.cameras.filter((camera) => camera.active).length;

  if (page === "station") {
    return (
      <>
        {row("wall", "Camera wall", `${service.cameras.length} cameras · ${live} live`, () => go("feeds"))}
        {row("duty", "Duty role", `${Object.keys(service.duty).length} assigned`, () => go("access"))}
        {row("locations", "Locations", `${service.cameras.length} placed`, () => go("placement"))}
        {row("access", "Access", cameraRoleIds.filter((id) => cameraCanView(service, id)).map((id) => cameraRoleNames[id]).join(", ") || "Nobody", () => go("access"))}
      </>
    );
  }
  if (page === "feeds") {
    return (
      <>
        <Viewer viewer={viewer} setViewer={setViewer} />
        {!cameraCanView(service, viewer) && <p className="v33-cam-note" data-feed-state="denied">{cameraRoleNames[viewer]} cannot watch cameras. No frames are sent.</p>}
        <div className="v33-cam-wall">
          {seen.map((camera) => (
            <div key={camera.id} className="v33-cam-slot">
              <button type="button" className="v33-cam-open" aria-label={`Open ${camera.name}`} onClick={() => go("feed", camera.id)}>
                <CameraFeed project={project} service={service} camera={camera} role={viewer} />
              </button>
              {cameraCanControl(service, viewer) && <Switch project={project} camera={camera} viewer={viewer} edit={edit} />}
            </div>
          ))}
        </div>
        {!service.cameras.length && <p className="v33-cam-note">No cameras yet. Add one in Camera locations.</p>}
        {row("detail", "Detail", service.detail === "active" ? "Active views only" : "All views",
          () => edit((s) => { setDetail(s, service.detail === "active" ? "all" : "active"); }))}
        {row("watch", "Who can watch", cameraRoleIds.filter((id) => cameraCanView(service, id)).map((id) => cameraRoleNames[id]).join(", ") || "Nobody", () => go("access"))}
      </>
    );
  }
  if (page === "feed") {
    const camera = service.cameras.find((entry) => entry.id === cameraId);
    if (!camera) return <p className="v33-cam-note">That camera is gone.</p>;
    return (
      <>
        <Viewer viewer={viewer} setViewer={setViewer} />
        <CameraFeed project={project} service={service} camera={camera} role={viewer} size="big" />
        <Switch project={project} camera={camera} viewer={viewer} edit={edit} />
      </>
    );
  }
  if (page === "placement") {
    const free = project.teams.filter((team) => !service.cameras.some((camera) => camera.placeId === team.id));
    return <Placement project={project} free={free} placeName={placeName} go={go} edit={edit} />;
  }
  return <Access project={project} setViewer={setViewer} go={go} edit={edit} />;
}

function Placement({ project, free, placeName, go, edit }: Pick<CameraPagesProps, "project" | "go" | "edit"> & { free: Society["teams"]; placeName(id: string): string }): React.JSX.Element {
  const service = project.cameras;
  const [place, setPlace] = React.useState(free[0]?.id ?? "");
  const chosen = free.some((team) => team.id === place) ? place : free[0]?.id ?? "";
  if (!service) return <></>;
  return (
    <>
      {service.cameras.map((camera, index) => (
        <div key={camera.id} className="v33-sys-field" data-sys-field={`camera-${camera.id}`}>
          <button type="button" className="v33-cam-link" onClick={() => go("feed", camera.id)}>{index + 1} · {camera.name}</button>
          <small>{placeName(camera.placeId)} · {camera.active ? "Active" : "Off"}</small>
          <button type="button" className="v33-sys-icon" aria-label={`Remove ${camera.name}`} onClick={() => edit((s) => { removeCamera(s, camera.id); })}><Icon name="x" /></button>
        </div>
      ))}
      {free.length > 0 && (
        <>
          <label className="v33-sys-field"><small>New camera at</small>
            <select aria-label="New camera place" value={chosen} onChange={(event) => setPlace(event.target.value)}>
              {free.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          </label>
          <button type="button" className="v33-sys-primary" data-action="add-camera" onClick={() => edit((s) => { addCamera(s, chosen); return "Camera added."; })}>Add camera</button>
        </>
      )}
      {row("wall", "Camera wall", `${service.cameras.length} cameras`, () => go("feeds"))}
    </>
  );
}

function Access({ project, setViewer, go, edit }: Pick<CameraPagesProps, "project" | "setViewer" | "go" | "edit">): React.JSX.Element {
  const service = project.cameras;
  const [person, setPerson] = React.useState(project.people[0]?.id ?? "");
  const [role, setRole] = React.useState<CameraRoleId>("dispatcher");
  if (!service) return <></>;
  const on = (id: CameraRoleId, key: "view" | "control"): boolean => (key === "view" ? cameraCanView(service, id) : cameraCanControl(service, id));
  return (
    <>
      <div className="v33-cam-matrix" role="table" aria-label="Role access">
        {cameraRoleIds.map((id) => (
          <div key={id} role="row" className="v33-sys-field" data-role-row={id}>
            <small>{cameraRoleNames[id]}</small>
            {(["view", "control"] as const).map((key) => (
              <label key={key}><input type="checkbox" aria-label={`${cameraRoleNames[id]} ${key}`} checked={on(id, key)} disabled={key === "control" && !cameraCanView(service, id)}
                onChange={(event) => edit((s) => { setRolePermission(s, id, key, event.target.checked); })} />{key === "view" ? "View" : "Control"}</label>
            ))}
          </div>
        ))}
      </div>
      <small className="v33-cam-hint">Operators can activate cameras. Dispatchers can view active feeds.</small>
      <label className="v33-sys-field"><small>On duty</small>
        <select aria-label="Person" value={person} onChange={(event) => setPerson(event.target.value)}>
          {project.people.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
        <select aria-label="Duty role" value={role} onChange={(event) => setRole(event.target.value as CameraRoleId)}>
          {cameraRoleIds.map((id) => <option key={id} value={id}>{cameraRoleNames[id]}</option>)}
        </select>
      </label>
      <button type="button" className="v33-sys-primary" data-action="assign-duty" disabled={!person} onClick={() => edit((s) => { setDuty(s, person, role); return "Duty set."; })}>Assign duty</button>
      {Object.entries(service.duty).map(([id, duty]) => (
        <div key={id} className="v33-sys-field" data-duty={id}><small>{project.people.find((entry) => entry.id === id)?.name ?? id}</small><b>{cameraRoleNames[duty]}</b>
          <button type="button" className="v33-sys-icon" aria-label="Clear duty" onClick={() => edit((s) => { setDuty(s, id, null); })}><Icon name="x" /></button></div>
      ))}
      <button type="button" className="v33-sys-primary" data-action="preview-operator" onClick={() => { setViewer("operator"); go("feeds"); }}>Preview as operator</button>
    </>
  );
}
