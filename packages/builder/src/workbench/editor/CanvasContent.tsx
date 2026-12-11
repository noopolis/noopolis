// The canvas markup: group frames with their members, ports, tie labels and the agent strip under the canvas.
import * as React from "react";
import { absolute, entity, personTitle, tone, type CanvasFrame, type CanvasScene, type CanvasTile, type PortPin, type Society } from "@noopolis/model";
import { count } from "@noopolis/ui";
import { Action, CanvasIcon } from "@noopolis/ui/react";
import { Avatar, groupIcon, needsModel, pageUrl } from "../shared/index.ts";

// The view the canvas was drawn with; the controller updates selection and tool classes afterwards.
export interface CanvasMarkupView { selected: string | null | undefined; tool: string | undefined; page: string }

interface Box { x: number; y: number; w: number; h: number }
const position = (b: Box): React.CSSProperties => ({ left: b.x, top: b.y, width: b.w, height: b.h });

export function Handles({ box, name }: { box: { id: string; ports: PortPin[] }; name: string }): React.JSX.Element {
  return <>{box.ports.map(({ kind, side, offset }) => {
    const label = (kind === "out" ? "Connect from " : "Connect to ") + name + " (" + side + ")";
    const style: Record<string, string> = { "--pin-offset": offset + "px" };
    return <button key={kind + side} className={"port " + kind + " flank-" + side} style={style} data-port={kind}
      data-side={side} data-id={box.id} aria-label={label} title={label} />;
  })}</>;
}

export function CastStrip({ society: s, view }: { society: Society; view: CanvasMarkupView }): React.JSX.Element {
  return <footer className="cast-strip"><div className="cast-caption"><CanvasIcon name="agent" /><span>Agents</span><small>{s.people.length}</small></div>
    <div className="cast-people">{s.people.map((p) => <button key={p.id} className={"cast-btn " + (p.id === view.selected ? "picked" : "")}
      data-action="select" data-id={p.id} aria-label={"Inspect " + p.name} title={p.name}><Avatar society={s} agent={p} /></button>)}
    <Action action="new-person" label="Add agent" icon="plus" className="add-cast" id={s.id} only canvas /></div>
    <a data-app-link className="view-all" href={pageUrl("agents")}>View all <CanvasIcon name="right" /></a></footer>;
}

function Actor({ society: s, view, tile: b }: { society: Society; view: CanvasMarkupView; tile: CanvasTile }): React.JSX.Element {
  const p = b.node, lead = b.group.node?.leadId === p.id;
  return <div className={"actor " + tone(s, p) + " " + (p.id === view.selected ? "chosen" : "")} data-node={p.id} style={position(b)}>
    <button className="actor-select" data-drag={p.id} data-action="select" data-id={p.id} aria-label={"Inspect " + p.name}>
      <span className="actor-image"><Avatar society={s} agent={p} />{lead && <i className="lead-marker" title="Group lead">◆</i>}</span>
      <b>{p.name}</b><small>{personTitle(s, p) || "Agent"}</small></button>
    {needsModel(s, p) && <button type="button" className="actor-needs-model" data-action="select" data-id={p.id} data-tab="memory"
      title={"Pick a model for " + p.name + " in its Mind tab"}>No model</button>}
    <Handles box={b} name={p.name} /></div>;
}

function SharedActor({ society: s, tile: b }: { society: Society; tile: CanvasTile }): React.JSX.Element {
  return <button className={"shared-node " + tone(s, b.node)} style={position(b)} data-shared={b.group.id + "/" + b.id}
    data-action="select" data-id={b.id}><Avatar society={s} agent={b.node} /><span><b>{b.node.name}</b><small>Shared member</small></span>
    <CanvasIcon name="relation" /></button>;
}

interface FrameProps { society: Society; view: CanvasMarkupView; scene: CanvasScene; frame: CanvasFrame }

function GroupFrame({ society: s, view, scene, frame: b }: FrameProps): React.JSX.Element {
  const t = b.node,
    name = t?.name || "Ungrouped",
    type = t?.groupType || (t ? "Team" : "Agents"),
    summary = b.summary && b.count,
    visibleParent = b.parent && scene.byId.has(b.parent.id),
    at = visibleParent ? b : { ...b, ...absolute(b) },
    drag = t ? { "data-drag": b.id } : {};
  return <article aria-label={name} className={"group-frame " + (b.nested ? "container-frame" : "") + " " + (t?.color || "gold") + " " +
    (view.selected === b.id ? "chosen" : "")} style={position(at)} data-frame={b.id}>
    <div className="group-head" {...drag}>
      <button className="group-title" {...drag} data-action="select" data-id={b.id}><i><CanvasIcon name={t ? groupIcon(t) : "people"} /></i>
        <b>{name}</b>{!summary && <small>{type}</small>}</button>
      <div className="group-meta">
        {t && view.page === "map" && <Action action="group-palette" label={"Add inside " + name} icon="plus" className="group-add" id={b.id} only canvas />}
        {!!b.nested && <Action action="focus" label={count(b.nested, "group")} icon="layers" className="subgroup-link" id={b.id} canvas />}
        {!b.summary && (b.tiles.length > 0 || !b.nested) &&
          <span className="group-count" title={count(b.tiles.length, "member")}><CanvasIcon name="agent" />{b.tiles.length}</span>}
      </div></div>
    {b.summary && !!b.count && <button className="group-summary" data-action="focus" data-id={b.id} aria-label={"Open " + name}>
      <span>{[b.summary.groups && count(b.summary.groups, "group"), count(b.summary.people, "agent")].filter(Boolean).join(" · ")}</span>
      {"Open " + type.toLowerCase() + " "}<CanvasIcon name="right" /></button>}
    {!b.count && <Action action="new-person" label="Add a member" icon="plus" className="blank-group" id={b.id} canvas />}
    {t && <Handles box={b} name={name} />}
    {b.tiles.map((tile) => tile.shared ? <SharedActor key={"shared:" + tile.id} society={s} tile={tile} />
      : <Actor key={tile.id} society={s} view={view} tile={tile} />)}
    {b.children.map((child) => <GroupFrame key={child.id} society={s} view={view} scene={scene} frame={child} />)}
  </article>;
}

export function MapContent({ society: s, view, scene }: { society: Society; view: CanvasMarkupView; scene: CanvasScene }): React.JSX.Element {
  const roots = scene.frames.filter((frame) => !frame.parent || !scene.byId.has(frame.parent.id));
  return <>
    <div className={"viewport " + (view.tool === "pan" ? "pan-mode" : "")} tabIndex={0} aria-label="Project canvas"><div className="world">
      {roots.map((frame) => <GroupFrame key={frame.id} society={s} view={view} scene={scene} frame={frame} />)}
      <svg className="wires" aria-hidden="true" width="1" height="1" />
      <div className="wire-labels">{scene.edges.flatMap(({ rel }) => rel ? [rel] : []).map((rel) =>
        <button key={rel.id} className="wire-label" data-action="edit-relation" data-id={rel.id} aria-label={"Edit " + rel.type + " relationship"}
          title={entity(s, rel.from)?.name + " → " + rel.type + " → " + entity(s, rel.to)?.name}>{rel.type}<span>›</span></button>)}</div>
    </div></div>
    {!scene.frames.length && <div className="empty-canvas"><i><CanvasIcon name="nodes" /></i><h2>Empty canvas</h2>
      <Action action="shelf" label="Add your first agent or group" icon="plus" className="button outline" canvas /></div>}
  </>;
}
