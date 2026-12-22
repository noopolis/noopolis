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
import { CameraAngle } from "./CameraAngle.tsx";
import { CameraFeed } from "./CameraFeed.tsx";
import { CameraMap } from "./CameraMap.tsx";
import { leaveDesk, lookAtDesk } from "./camera-desk-look.ts";
import { SystemsArt } from "./SystemsArt.tsx";
import { mayEditStation, watchRole, type CameraPage, type Watching } from "./camera-model.ts";

export interface CameraPagesProps {
  project: Society;
  page: CameraPage;
  cameraId: string | null;
  watching: Watching;
  setWatching(next: Watching): void;
  /** The resident last watched; the viewer offers to go back to them after the designer edits duty. */
  lastResident: string | null;
  go(page: CameraPage, cameraId?: string): void;
  /** Applies a change to the open project and draws this panel again (the project is edited in place). */
  edit(change: ProjectChange): void;
}

/** Rendered world views on one wall: each is an engine of its own, so the rest show a schematic. */
const RENDER_LIMIT = 4;

/** Opening a camera takes the world's own view to the camera's place; leaving it puts the view back (the pane's own
 *  close control). Only a viewer who may watch reaches this page's feed, but the designer may open any camera. */
function CameraFocus({ placeId, look }: { placeId: string; look: Camera["view"] }): null {
  React.useEffect(() => {
    // The visit is the world's own request: it opens the place without selecting it, so no inspector opens and none
    // outlives the camera.
    const pane = mainPane();
    pane?.dispatchEvent(new CustomEvent<VisitPlaceDetail>("noopolis-visit-place", { detail: { id: placeId } }));
    // The camera's own panel says where the world is looking, so the world's place card would only repeat it.
    document.documentElement.dataset["cameraFocus"] = placeId;
    return () => {
      delete document.documentElement.dataset["cameraFocus"];
      (pane?.isConnected ? pane : mainPane())?.dispatchEvent(new CustomEvent<VisitPlaceDetail>("noopolis-visit-place", { detail: { id: null } }));
    };
  }, [placeId]);
  // A desk camera has the world stand at eye level in the room as well, the same view its tile shows; choosing
  // Overhead again takes it back to the sky, with the feed still open.
  React.useEffect(() => {
    const pane = mainPane();
    if (look !== "desk" || !pane) return undefined;
    const stop = lookAtDesk(pane, placeId);
    return () => { stop(); leaveDesk(pane); };
  }, [placeId, look]);
  return null;
}

const row = (key: string, label: string, value: string, onClick?: () => void, disabled = false): React.JSX.Element => (
  <button key={key} type="button" className="v33-sys-field" data-sys-field={key} disabled={disabled || !onClick} onClick={onClick}>
    <small>{label}</small><b>{value}</b>{onClick && !disabled && <Icon name="right" />}
  </button>
);

const watchValue = (watching: Watching): string =>
  watching.kind === "designer" ? "designer" : watching.kind === "preview" ? `role:${watching.role}` : `resident:${watching.personId ?? ""}`;

function Viewer({ project, watching, setWatching, lastResident }: Pick<CameraPagesProps, "project" | "watching" | "setWatching" | "lastResident">): React.JSX.Element {
  const service = project.cameras;
  const choose = (value: string): void => {
    if (value === "designer") return setWatching({ kind: "designer" });
    if (value.startsWith("role:")) {
      const role = cameraRoleIds.find((id) => id === value.slice(5));
      if (role) setWatching({ kind: "preview", role });
      return;
    }
    setWatching({ kind: "resident", personId: value.slice(9) || null });
  };
  const again = watching.kind !== "resident" && lastResident ? project.people.find((entry) => entry.id === lastResident) : undefined;
  return (
    <div className="v33-cam-viewer" data-watching={watching.kind}>
      <label className="v33-sys-field"><small>Watching as</small>
        <select aria-label="Watching as" aria-describedby={watching.kind === "preview" ? "v33-cam-preview-hint" : undefined} value={watchValue(watching)} onChange={(event) => choose(event.target.value)}>
          <option value="designer">Designer (no feed)</option>
          <optgroup label="Designer preview as a role">
            {cameraRoleIds.map((id) => <option key={id} value={`role:${id}`}>Preview as {cameraRoleNames[id]}</option>)}
          </optgroup>
          <optgroup label="Resident, by duty">
            <option value="resident:">No one signed in</option>
            {project.people.map((entry) => <option key={entry.id} value={`resident:${entry.id}`}>{entry.name}{service ? ` · ${cameraRoleNames[service.duty[entry.id] ?? "public"]}` : ""}</option>)}
          </optgroup>
        </select>
      </label>
      {again && <button type="button" className="v33-sys-primary" data-viewer="resident-again" onClick={() => setWatching({ kind: "resident", personId: again.id })}>Watch as {again.name} again</button>}
      {watching.kind === "resident" && watching.personId && service && (
        <small className="v33-cam-hint" data-hint="resident">
          {project.people.find((entry) => entry.id === watching.personId)?.name} {service.duty[watching.personId] ? `is on duty as ${cameraRoleNames[service.duty[watching.personId] ?? "public"]}.` : "is not on duty and watches as Public."}
        </small>
      )}
      {watching.kind === "preview" && <small id="v33-cam-preview-hint" className="v33-cam-hint v33-cam-quiet" data-hint="preview">Designer preview as {cameraRoleNames[watching.role]}. Residents get only what their duty allows.</small>}
      {watching.kind === "designer" && <small className="v33-cam-hint" data-hint="designer">The designer watches no feed. Pick a resident or preview a role.</small>}
    </div>
  );
}

function Setup({ project, edit, mayEdit }: Pick<CameraPagesProps, "project" | "edit"> & { mayEdit: boolean }): React.JSX.Element {
  const [place, setPlace] = React.useState(project.teams[0]?.id ?? "");
  return (
    <>
      <label className="v33-sys-field"><small>Station place</small>
        <select aria-label="Station place" disabled={!mayEdit} value={place} onChange={(event) => setPlace(event.target.value)}>
          {project.teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select>
      </label>
      <button type="button" className="v33-sys-primary" data-action="install-station" disabled={!place || !mayEdit}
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
      onClick={() => edit((s) => { const on = !camera.active; setCameraActive(s, camera.id, on, viewer); return on ? "Camera on." : "Camera off."; })}>
      {camera.active ? "Deactivate preview" : "Preview activation"}
    </button>
  );
}

function CameraPage(props: CameraPagesProps): React.JSX.Element {
  const { project, page, cameraId, watching, setWatching, go, lastResident } = props;
  const mayEdit = mayEditStation(watching);
  const edit = (change: ProjectChange): void => { if (!mayEdit) throw Error("Only the designer edits the police station."); props.edit(change); };
  const service = project.cameras;
  if (!service) return <Setup project={project} edit={edit} mayEdit={mayEdit} />;
  const viewer = watchRole(service, watching);
  const placeName = (id: string): string => project.teams.find((team) => team.id === id)?.name ?? id;
  const seen = visibleCameras(service, viewer);
  const live = service.cameras.filter((camera) => camera.active).length;

  if (page === "station") {
    const watchers = cameraRoleIds.filter((id) => cameraCanView(service, id)).map((id) => cameraRoleNames[id]).join(" + ") || "Nobody";
    return (
      <>
        <button type="button" className="v33-sys-card" data-sys-field="wall" onClick={() => go("feeds")}>
          <SystemsArt kind="services" />
          <span><b>Camera wall</b><small>{live} active · {service.cameras.length - live} inactive</small></span>
          <Icon name="right" />
        </button>
        {row("duty", "Duty role", [...new Set(Object.values(service.duty).map((id) => cameraRoleNames[id]))].join(" + ") || "Nobody on duty", () => go("access"))}
        {row("locations", "Locations", "Map of cameras", () => go("placement"))}
        {row("access", "Access", watchers, () => go("access"))}
        <button type="button" className="v33-sys-primary" data-action="open-wall" onClick={() => go("feeds")}><Icon name="eye" />Open camera wall</button>
      </>
    );
  }
  if (page === "feeds") {
    return (
      <>
        <Viewer project={project} watching={watching} setWatching={setWatching} lastResident={lastResident} />
        {watching.kind !== "designer" && !cameraCanView(service, viewer) && <p className="v33-cam-note" data-feed-state="denied">{cameraRoleNames[viewer]} cannot watch cameras. No frames are sent.</p>}
        <div className="v33-cam-wall">
          {watching.kind !== "designer" && seen.map((camera, index) => (
            <div key={camera.id} className="v33-cam-slot">
              <button type="button" className="v33-cam-open" aria-label={`Open ${camera.name}`} onClick={() => go("feed", camera.id)}>
                <CameraFeed project={project} service={service} camera={camera} role={viewer} render={index < RENDER_LIMIT} />
              </button>
              {cameraCanControl(service, viewer) && <Switch project={project} camera={camera} viewer={viewer} edit={props.edit} />}
            </div>
          ))}
        </div>
        {!service.cameras.length && <p className="v33-cam-note">No cameras yet. Add one in Camera locations.</p>}
        {row("detail", "Designer · Detail", service.detail === "active" ? "Active views only" : "All views",
          () => edit((s) => { setDetail(s, service.detail === "active" ? "all" : "active"); }), !mayEdit)}
        {row("watch", "Who can watch", cameraRoleIds.filter((id) => cameraCanView(service, id)).map((id) => cameraRoleNames[id]).join(" + ") || "Nobody", () => go("access"))}
      </>
    );
  }
  if (page === "feed") {
    const camera = service.cameras.find((entry) => entry.id === cameraId);
    if (!camera) return <p className="v33-cam-note">That camera is gone.</p>;
    return (
      <>
        {camera.active && <CameraFocus placeId={camera.placeId} look={camera.view} />}
        <Viewer project={project} watching={watching} setWatching={setWatching} lastResident={lastResident} />
        <CameraAngle project={project} service={service} camera={camera} role={viewer} mayEdit={mayEdit} edit={props.edit} />
        {row("view", "View", project.teams.find((team) => team.id === camera.placeId)?.name ?? camera.placeId)}
        {row("detail", "Designer detail", camera.active ? "Full local detail" : "No detail request")}
        {row("access", "Access", cameraRoleIds.filter((id) => cameraCanView(service, id)).map((id) => cameraRoleNames[id]).join(" + ") || "Nobody", () => go("access"))}
        <Switch project={project} camera={camera} viewer={viewer} edit={props.edit} />
      </>
    );
  }
  if (page === "placement") {
    const free = project.teams.filter((team) => !service.cameras.some((camera) => camera.placeId === team.id));
    return <Placement project={project} free={free} placeName={placeName} go={go} edit={edit} mayEdit={mayEdit} />;
  }
  return <Access project={project} watching={watching} setWatching={setWatching} lastResident={lastResident} go={go} edit={edit} mayEdit={mayEdit} />;
}

function Placement({ project, free, placeName, go, edit, mayEdit }: Pick<CameraPagesProps, "project" | "go" | "edit"> & { mayEdit: boolean; free: Society["teams"]; placeName(id: string): string }): React.JSX.Element {
  const service = project.cameras;
  const [place, setPlace] = React.useState(free[0]?.id ?? "");
  const [selected, setSelected] = React.useState<string | null>(null);
  const chosen = free.some((team) => team.id === place) ? place : free[0]?.id ?? "";
  if (!service) return <></>;
  return (
    <>
      <CameraMap project={project} cameras={service.cameras} selected={selected} onSelect={setSelected} />
      {selected && service.cameras.some((camera) => camera.id === selected) && row("open", "Selected camera", service.cameras.find((camera) => camera.id === selected)?.name ?? "", () => go("feed", selected))}
      {service.cameras.map((camera, index) => (
        <div key={camera.id} className="v33-sys-field" data-sys-field={`camera-${camera.id}`} data-selected={selected === camera.id}>
          <button type="button" className="v33-cam-link" onClick={() => go("feed", camera.id)}>{index + 1} · {camera.name}</button>
          <small>{placeName(camera.placeId)} · {camera.active ? "Active" : "Off"}</small>
          <button type="button" className="v33-sys-icon" aria-label={`Remove ${camera.name}`} disabled={!mayEdit} onClick={() => edit((s) => { removeCamera(s, camera.id); })}><Icon name="x" /></button>
        </div>
      ))}
      {free.length > 0 && (
        <>
          <label className="v33-sys-field"><small>New camera at</small>
            <select aria-label="New camera place" disabled={!mayEdit} value={chosen} onChange={(event) => setPlace(event.target.value)}>
              {free.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          </label>
          <button type="button" className="v33-sys-primary" data-action="add-camera" disabled={!mayEdit} onClick={() => edit((s) => { addCamera(s, chosen); return "Camera added."; })}>Add camera</button>
        </>
      )}
      <button type="button" className="v33-sys-primary" data-action="open-wall" onClick={() => go("feeds")}><Icon name="grid" />Camera wall</button>
    </>
  );
}

function Access({ project, watching, setWatching, lastResident, go, edit, mayEdit }: Pick<CameraPagesProps, "project" | "watching" | "setWatching" | "lastResident" | "go" | "edit"> & { mayEdit: boolean }): React.JSX.Element {
  const service = project.cameras;
  const [person, setPerson] = React.useState(project.people[0]?.id ?? "");
  const [role, setRole] = React.useState<CameraRoleId>("dispatcher");
  if (!service) return <></>;
  const on = (id: CameraRoleId, key: "view" | "control"): boolean => (key === "view" ? cameraCanView(service, id) : cameraCanControl(service, id));
  return (
    <>
      <Viewer project={project} watching={watching} setWatching={setWatching} lastResident={lastResident} />
      {!mayEdit && <small className="v33-cam-hint" data-hint="read-only">Only the designer edits access. A resident cannot grant themselves anything.</small>}
      <small className="v33-cam-hint" data-hint="scope">These permissions belong to this saved copy. Copies opened elsewhere keep their own and run separately.</small>
      <div className="v33-cam-matrix" role="table" aria-label="Role access">
        <div role="row" className="v33-cam-head"><small>Station role</small><small>View</small><small>Control</small></div>
        {cameraRoleIds.map((id) => (
          <div key={id} role="row" className="v33-sys-field" data-role-row={id}>
            <small>{cameraRoleNames[id]}{id === "public" ? " · not on duty" : ""}</small>
            {(["view", "control"] as const).map((key) => (
              <label key={key}><input type="checkbox" aria-label={`${cameraRoleNames[id]} ${key}`} checked={on(id, key)} disabled={!mayEdit || (key === "control" && !cameraCanView(service, id))}
                onChange={(event) => edit((s) => { setRolePermission(s, id, key, event.target.checked); })} /></label>
            ))}
          </div>
        ))}
      </div>
      <small className="v33-cam-hint">Operators can activate cameras. Dispatchers can view active feeds.</small>
      <label className="v33-sys-field"><small>On duty</small>
        <select aria-label="Person" disabled={!mayEdit} value={person} onChange={(event) => setPerson(event.target.value)}>
          {project.people.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
        <select aria-label="Duty role" disabled={!mayEdit} value={role} onChange={(event) => setRole(event.target.value as CameraRoleId)}>
          {cameraRoleIds.map((id) => <option key={id} value={id}>{cameraRoleNames[id]}</option>)}
        </select>
      </label>
      <button type="button" className="v33-sys-primary" data-action="assign-duty" disabled={!person || !mayEdit} onClick={() => edit((s) => { setDuty(s, person, role); return "Duty set."; })}>Assign duty</button>
      {Object.entries(service.duty).map(([id, duty]) => (
        <div key={id} className="v33-sys-field" data-duty={id}><small>{project.people.find((entry) => entry.id === id)?.name ?? id}</small><b>{cameraRoleNames[duty]}</b>
          <button type="button" className="v33-sys-icon" aria-label="Clear duty" disabled={!mayEdit} onClick={() => edit((s) => { setDuty(s, id, null); })}><Icon name="x" /></button></div>
      ))}
      <button type="button" className="v33-sys-primary" data-action="preview-operator" disabled={!mayEdit} onClick={() => { setWatching({ kind: "preview", role: "operator" }); go("feeds"); }}><Icon name="eye" />Preview as operator</button>
    </>
  );
}

/** The street view's area request (worlds/engines/street/view/street-area-frame.ts), asked of the main pane by event. */
interface FrameInset { left: number; right: number; top: number; bottom: number }
interface FrameAreaDetail { ids: readonly string[] | null; inset?: FrameInset }
interface VisitPlaceDetail { id: string | null }
const mainPane = (): HTMLElement | undefined => [...document.querySelectorAll<HTMLElement>(".orbit-pane")].find((el) => !el.closest(".v33-cam-render"));

/** The part of the pane the panels, the dock and the top bar cover, so the framed area stays clear of them. */
function coveredBy(pane: HTMLElement): FrameInset {
  const box = pane.getBoundingClientRect(), inset: FrameInset = { left: 0, right: 0, top: 64, bottom: 0 };
  const panel = document.querySelector<HTMLElement>(".v33-systems-panel")?.getBoundingClientRect();
  if (panel && panel.width > 0) {
    if (panel.width < box.width * 0.7) inset.right = Math.max(0, box.right - panel.left + 12);
    else inset.bottom = Math.max(0, box.bottom - panel.top + 12);
  }
  const dock = document.querySelector<HTMLElement>(".live-dock")?.getBoundingClientRect();
  if (dock && dock.width > 0) inset.bottom = Math.max(inset.bottom, box.bottom - dock.top + 12);
  return inset;
}

/** While the station, wall, map or access pages show, the world looks at the neighbourhood the cameras stand in, as
 *  tight as keeps every camera, the station and the panels' edges in view: no place is selected and no cutaway opens.
 *  Leaving puts the exact earlier view back, at once. Framing waits for any flight already under way (a camera just
 *  closed) to land, so the view it keeps is the one the viewer left. Moving between these pages frames again. */
function CameraArea({ ids, on, page }: { ids: readonly string[]; on: boolean; page: string }): null {
  const key = ids.join(",");
  const frame = React.useRef(0);
  React.useEffect(() => {
    if (!on) return;
    return () => {
      cancelAnimationFrame(frame.current);
      mainPane()?.dispatchEvent(new CustomEvent<FrameAreaDetail>("noopolis-frame-area", { detail: { ids: null } }));
    };
  }, [on]);
  React.useEffect(() => {
    if (!on) return;
    let last = "", still = 0;
    const settle = (): void => {
      const pane = mainPane(), now = pane?.dataset["camera"] ?? "";
      const free = !!pane && !pane.dataset["cutaway"] && !pane.hasAttribute("data-camera-low") && !pane.dataset["cameraTransition"];
      still = free && now && now === last ? still + 1 : 0;
      last = free ? now : "";
      if (!pane || still < 4) { frame.current = requestAnimationFrame(settle); return; }
      pane.dispatchEvent(new CustomEvent<FrameAreaDetail>("noopolis-frame-area", { detail: { ids: key.split(","), inset: coveredBy(pane) } }));
    };
    frame.current = requestAnimationFrame(settle);
    return () => cancelAnimationFrame(frame.current);
  }, [key, on, page]);
  return null;
}

export function CameraPages(props: CameraPagesProps): React.JSX.Element {
  const service = props.project.cameras;
  const ids = service ? [...new Set([service.stationId, ...service.cameras.map((camera) => camera.placeId)].filter((id): id is string => !!id))] : [];
  // A feed that is off opens no place: the world stays at the neighbourhood, as the board keeps it.
  const open = props.page === "feed" && !!service?.cameras.find((camera) => camera.id === props.cameraId)?.active;
  return <><CameraArea ids={ids} on={!!service && !open && ids.length > 0} page={props.page} /><CameraPage {...props} /></>;
}
