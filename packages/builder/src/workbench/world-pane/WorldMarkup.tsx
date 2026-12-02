// The world pane markup every engine draws into: the HUD with the title card, the canvas, node buttons,
// node pages and the view dock, inside the stage with its camera tools. Engines query these classes and
// data attributes, and fill the empty containers themselves.
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { entity, type Society } from "@noopolis/model";
import { count, worldActionTone } from "../../ui/index.ts";
import { Action, CanvasIcon } from "../../ui/components.ts";
import { hasSession } from "../../simulation/live/index.ts";
import { skins } from "../../worlds/contract/index.ts";

// The HUD holds the group breadcrumb, the title card, the toolbox, world builder action, and the view/floor footer.
// The view dock at the bottom holds the camera mode and gesture hint beside the zoom bar.
export function OrbitView({ card, actions }: { card: React.ReactNode; actions?: React.ReactNode }): React.JSX.Element {
  return <div className="orbit-pane"><div className="world-hud"><nav className="orbit-path" aria-label="Group path" hidden />{card}
    {actions}
    <div className="world-hud-footer">
      <div className="world-hud-view-row">
        <span className="world-hud-footer-label">View</span>
        <div className="view-layers" role="group" aria-label="Show on the map" />
      </div>
    </div></div>
    <div className="orbit-space" tabIndex={0} role="group" aria-label="3D hierarchy. Choose Pan or Orbit. Scroll to explore.">
      <canvas id="orbit" aria-hidden="true" /><div className="orbit-nodes" /></div>
    <div className="orbit-pages" role="group" aria-label="More nodes" hidden>
      <button data-orbit-page="-1" aria-label="Previous nodes"><CanvasIcon name="left" /></button><output aria-live="polite" />
      <button data-orbit-page="1" aria-label="Next nodes"><CanvasIcon name="right" /></button></div>
    <div className="view-dock"><div className="orbit-tools" role="group" aria-label="3D camera">
      <button type="button" data-orbit-tool="pan" aria-pressed="true" title="Drag to pan. Hold Command to orbit."><CanvasIcon name="hand" />Pan</button>
      <button type="button" data-orbit-tool="orbit" aria-pressed="false" title="Drag to orbit. Hold Command to pan."><CanvasIcon name="orbit" />Orbit</button>
    </div><span className="gesture-hint"><span data-camera-hint="">Drag to pan</span><i />Scroll to zoom</span></div></div>;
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
const PendingKpis = (): React.JSX.Element => <div className="world-kpis-block" data-pending-hud="kpis" aria-hidden="true">
  <dl className="world-kpis">{kpiLabels.map((label) => <div key={label} className="stat-tile"><dt>{label}</dt><dd><b>–</b><small>–</small></dd></div>)}</dl>
  <div className="world-kpis-foot"><span>Change appears after a few minutes</span>
    <button type="button" className="world-kpis-expand hud-chip" disabled tabIndex={-1}>Trends</button></div></div>;

// The street engine's toolbox search before the engine arrives, where the engine puts it.
const PendingToolbar = (): React.JSX.Element => <div className="city-toolbar" data-pending-hud="toolbar" aria-hidden="true">
  <div className="city-toolbar-panel"><span className="city-search" /></div></div>;

export function WorldMarkup({ society: s, focus: focusId, previewTitle, worldBuilderOpen, stage }: WorldMarkupProps): React.JSX.Element {
  const focus = entity(s, focusId) || s;
  const live = !previewTitle && hasSession(s);
  const card = <header className="map-title world-card">
    {previewTitle && <><button type="button" className="skin-preview-back" data-action="close-preview" aria-label="Back to Library">
      <CanvasIcon name="left" /><span>Library</span></button><strong className="skin-preview-title">{previewTitle}</strong></>}
    <div className="title-line"><h1 className="canvas-heading">{focus.name}</h1></div>
    <p>{[count(s.people.length, "agent"), count(s.teams.length, "group")].join(" · ")}</p>
    {live && <PendingKpis />}</header>;
  const actions = !previewTitle ? <div className="world-hud-actions">
    <button
      type="button"
      className="world-hud-builder-btn"
      data-action="world-builder"
      data-world-builder-toggle=""
      data-tone={worldActionTone}
      aria-label="World builder"
      title="Open World builder"
      aria-pressed={!!worldBuilderOpen}
    >
      <CanvasIcon name="globe" />
      <span>World builder</span>
    </button>
  </div> : null;
  return <>
    {!previewTitle && <div className="live-mount" />}
    <div className="map-stage" ref={stage}><div className="stage-tools"><Action action="fit" label="Fit view" icon="fit" only canvas /></div>
      {!previewTitle && <div className="add-wrap"><Action action="shelf" label="Add node" icon="plus" className="button coral-action" canvas /></div>}
      <OrbitView card={<>{card}{!previewTitle && skins.resolve(s).engine === "street" && <PendingToolbar />}</>} actions={actions} />
      {!previewTitle && !s.teams.length && !s.people.length && <div className="empty-canvas"><h2>Build your society</h2>
        <Action action="shelf" label="Place your first group" icon="plus" className="button outline" canvas /></div>}
      <div className="stage-bottom"><div className="canvas-tools"><Action action="zoom-out" label="Zoom out" icon="minus" only canvas />
        <button data-action="fit" data-zoom="" title="Fit view">100%</button><Action action="zoom-in" label="Zoom in" icon="plus" only canvas /></div></div></div>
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
