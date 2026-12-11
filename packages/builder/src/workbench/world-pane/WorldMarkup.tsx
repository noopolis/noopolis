// The world pane markup every engine draws into: the HUD with the title card, the canvas, node buttons,
// node pages and the view dock, inside the stage with its camera tools. Engines query these classes and
// data attributes, and fill the empty containers themselves.
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { entity, type Society } from "@noopolis/model";
import { count } from "@noopolis/ui";
import { Action, CanvasIcon } from "@noopolis/ui/react";
import { hasSession } from "../../simulation/live/index.ts";
import { skins, streetOnMap } from "../../worlds/contract/index.ts";

const placeBuildings = [
  ["house", "House"],
  ["workplace", "Workplace"],
  ["cafe", "Cafe"],
  ["cinema", "Cinema"],
  ["gym", "Gym"],
  ["clinic", "Clinic"],
  ["grocery", "Grocery"],
  ["park", "Park"],
] as const;

// The HUD holds the group breadcrumb, the title card, follow chip, mode switch, toolbox, and the floor footer.
// The map dock at the bottom left holds the minimap with fit, zoom and camera mode along its top and the map credit
// along its bottom, then the map layers; the gesture hint sits alone at the bottom center.
export function OrbitView({ card, actions, path, worldMode = "live" }: {
  card: React.ReactNode;
  actions?: React.ReactNode;
  path?: React.ReactNode;
  worldMode?: "live" | "edit";
}): React.JSX.Element {
  return <div className="orbit-pane"><div className="world-hud" data-world-mode={worldMode}>
    <nav className="orbit-path" aria-label="Group path" hidden={!path}>{path}</nav>{card}
    {actions}
    <div className="world-hud-footer" /></div>
    <div className="orbit-space" tabIndex={0} role="group" aria-label="3D hierarchy. Choose Pan or Orbit. Scroll to explore.">
      <canvas id="orbit" aria-hidden="true" /><div className="orbit-nodes" /></div>
    <div className="orbit-pages" role="group" aria-label="More nodes" hidden>
      <button data-orbit-page="-1" aria-label="Previous nodes"><CanvasIcon name="left" /></button><output aria-live="polite" />
      <button data-orbit-page="1" aria-label="Next nodes"><CanvasIcon name="right" /></button></div>
    <div className="map-dock" role="group" aria-label="Map controls">
      <div className="map-dock-map"><div className="map-dock-camera">
        <Action action="fit" label="Fit view" icon="fit" only canvas />
        <div className="map-dock-zoom" role="group" aria-label="Zoom"><Action action="zoom-out" label="Zoom out" icon="minus" only canvas />
          <button type="button" data-action="fit" data-zoom="" title="Fit view">100%</button><Action action="zoom-in" label="Zoom in" icon="plus" only canvas /></div>
        <div className="orbit-tools" role="group" aria-label="3D camera">
          <button type="button" data-orbit-tool="pan" aria-pressed="true" title="Drag to pan. Hold Command to orbit."><CanvasIcon name="hand" />Pan</button>
          <button type="button" data-orbit-tool="orbit" aria-pressed="false" title="Drag to orbit. Hold Command to pan."><CanvasIcon name="orbit" />Orbit</button>
        </div>
      </div></div>
      <div className="view-layers" role="group" aria-label="Show on the map" />
    </div>
    <span className="gesture-hint"><span data-camera-hint="">Drag to pan</span><i />Scroll to zoom</span></div>;
}

export interface WorldMarkupProps {
  society: Society;
  focus: string;
  // A Library skin preview names its skin and leads back to the Library instead of editing.
  previewTitle?: string | undefined;
  worldBuilderOpen?: boolean | undefined;
  stage?: React.Ref<HTMLDivElement>;
}

// The live figures (worlds/shared/view/world-kpis.ts) before the first frame, at the size they will have, so the
// toolbox below them never moves when they arrive.
const kpiLabels = ["Travelling", "In place", "Vehicles"];
const PendingKpis = ({ hasCrowd }: { hasCrowd: boolean }): React.JSX.Element => <div className="world-kpis-block" data-pending-hud="kpis" aria-hidden="true">
  <dl className="world-kpis">{kpiLabels.map((label) => <div key={label} className="stat-tile"><dt>{label}</dt><dd><b>–</b><small>–</small></dd></div>)}</dl>
  {hasCrowd && <p className="world-kpis-crowd">– in the crowd</p>}
  <div className="world-kpis-foot"><span>Just started</span>
    <button type="button" className="world-kpis-expand ds-chip is-button" disabled tabIndex={-1}>Trends</button></div></div>;

// The street engine's toolbox search before the engine arrives, where the engine puts it.
const PendingToolbar = (): React.JSX.Element => <div className="city-toolbar" data-pending-hud="toolbar" aria-hidden="true">
  <div className="city-toolbar-panel"><span className="city-search" /></div></div>;

// Under Add, once a society has a home and nobody has work yet: a workplace for them.
function NextAddition({ society: s }: { society: Society }): React.JSX.Element | null {
  const groups = s.teams.filter((team) => team.id !== s.rootGroupId);
  const home = groups.find((team) => team.groupType === "Household");
  if (!(s.projectType === "society" || !s.projectType) || !home || groups.some((team) => team.groupType !== "Household")) return null;
  return <div className="next-addition"><p><b>Next</b> Add a workplace, a shop, office or cafe where people spend their day.</p>
    <Action action="new-team" data-target="type/Organization" label="Add a workplace" icon="plus" className="button quiet" canvas /></div>;
}

// The next step of an empty project, over the world: its first group, then the first person in it.
function NextStep({ society: s }: { society: Society }): React.JSX.Element | null {
  const groups = s.teams.filter((team) => team.id !== s.rootGroupId);
  const society = s.projectType === "society" || !s.projectType;
  if (s.people.length) return null;
  if (!groups.length) return <div className="empty-canvas"><h2>{society ? "Build your society" : "Build your " + s.projectType}</h2>
    <p>{society ? "Start with a home or a workplace and the people in it." : "Start with a department and the people in it."}</p>
    <Action action="new-team" label="Place your first group" icon="plus" className="button coral-action" canvas />
    <Action action="shelf" label="Or choose a ready-made one" className="button quiet" canvas /></div>;
  const group = groups.at(-1);
  return group ? <div className="empty-canvas next-step"><p>{group.name} has nobody in it yet.</p>
    <Action action="new-person" id={group.id} label={"Add the first person"} icon="plus" className="button coral-action" canvas /></div> : null;
}

export function WorldMarkup({ society: s, focus: focusId, previewTitle, worldBuilderOpen, stage }: WorldMarkupProps): React.JSX.Element {
  // Stories open inside a place. Reserve the breadcrumb with its own labels so wrapping matches
  // the street view, which replaces these stand-ins with the working trail when it mounts.
  const place = s.worldFocus && s.teams.find((team) => team.id === s.worldFocus?.place);
  const district = place && s.districts?.find((item) => item.id === (place.cityDistrict ?? place.parentId));
  const area = district ?? (s.districts?.length === 1 ? s.districts[0] : undefined);
  const path = place && <>
    <button type="button" disabled data-pending-hud="path">{s.name}</button><CanvasIcon name="right" />
    {area && <><button type="button" disabled>{area.name}</button><CanvasIcon name="right" /></>}
    <span aria-current="page">{place.name}</span>
  </>;
  const focus = place || entity(s, focusId) || s;
  const live = !previewTitle && hasSession(s);
  const card = <header className="map-title world-card" data-expects-crowd={s.population || s.populationSettings ? true : undefined}>
    <div className="title-line">
      <h1 className="canvas-heading">{focus.name}</h1>
      {/* The open place's chat window (WorldPane.tsx names the place and keeps it pressed while open). */}
      {!previewTitle && <button type="button" className="icon-btn world-hud-chat-btn" data-action="chat" aria-pressed="false" hidden>
        <CanvasIcon name="chat" /><span>Chat</span></button>}
      {!previewTitle && (
        <button
          type="button"
          className="icon-btn world-hud-settings-btn"
          data-action="project-settings"
          aria-label="Project settings"
          title="Project settings"
        >
          <CanvasIcon name="settings" />
        </button>
      )}
    </div>
    <p>{[count(s.people.length, "agent"), count(s.teams.length, "group")].join(" · ")}</p>
    {live && <PendingKpis hasCrowd={Boolean(s.population || s.populationSettings) || (s.people.length > 0 && streetOnMap(s))} />}</header>;
  const actions = !previewTitle ? <div className="world-hud-actions">
    <div className="world-hud-mode-switch" role="group" aria-label="World mode">
      <button
        type="button"
        className="world-hud-mode-btn"
        data-action="world-mode"
        data-id="live"
        aria-pressed={!worldBuilderOpen}
      >
        <span className="world-hud-live-dot" aria-hidden="true" />
        <span>Live</span>
      </button>
      <button
        type="button"
        className="world-hud-mode-btn"
        data-action="world-mode"
        data-id="edit"
        aria-pressed={!!worldBuilderOpen}
      >
        <CanvasIcon name="edit" />
        <span>Edit world</span>
      </button>
    </div>
    <div className="world-hud-edit-palette" aria-label="World edit sections">
      <div className="world-hud-edit-status">
        <span className="world-hud-paused-dot" aria-hidden="true" />
        <span>Simulation paused</span>
      </div>
      {skins.resolve(s).engine === "street" && (
        <div className="world-hud-place-section" aria-label="Place building">
          <span className="world-hud-place-label">Place building</span>
          <div className="world-hud-place-grid" role="group" aria-label="Place building">
            {placeBuildings.map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                className="world-hud-place-btn"
                data-place-building={kind}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  </div> : null;
  return <>
    <div className="map-stage" ref={stage}>
      {!previewTitle && <div className="add-wrap"><Action action="shelf" label="Add" icon="plus" className="button coral-action" canvas />
        <NextAddition society={s} /></div>}
      <OrbitView
        path={path}
        card={<>{card}{!previewTitle && skins.resolve(s).engine === "street" && <PendingToolbar />}</>}
        actions={actions}
        worldMode={worldBuilderOpen ? "edit" : "live"}
      />
      {!previewTitle && <NextStep society={s} />}</div>
  </>;
}

// Draws fresh world pane markup into a panel at once, for harnesses that mount an engine on it directly.
const roots = new WeakMap<HTMLElement, { root: Root; drawn: number }>();
export function renderWorldPane(panel: HTMLElement, society: Society, focus: string = society.id): void {
  const entry = roots.get(panel) ?? { root: createRoot(panel), drawn: 0 };
  roots.set(panel, entry);
  entry.drawn++;
  flushSync(() => entry.root.render(<WorldMarkup key={entry.drawn} society={society} focus={focus} />));
}
