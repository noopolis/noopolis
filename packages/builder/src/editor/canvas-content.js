import { entity, tone } from "@noopolis/model";
import { pageUrl } from "../workbench/shared/index.ts";
import { esc as e, iconMarkup as icon } from "../ui/index.ts";
import { absolute } from "@noopolis/model";
import { btn, groupIcon, handles } from "../workbench/shared/index.ts";
import { count } from "../ui/index.ts";
import { avatar } from "../worlds/manifest.ts";

export function castStrip(s, u) {
  return `<footer class="cast-strip"><div class="cast-caption">${icon("agent")}<span>Agents</span><small>${s.people.length}</small></div><div class="cast-people">${s.people.map((p) => `<button class="cast-btn ${p.id === u.selected ? "picked" : ""}" data-action="select" data-id="${e(p.id)}" aria-label="Inspect ${e(p.name)}" title="${e(p.name)}">${avatar(s, p)}</button>`).join("")}${btn("new-person", "Add agent", "plus", "add-cast", s.id, true)}</div><a data-app-link class="view-all" href="${e(pageUrl("agents"))}">View all ${icon("right")}</a></footer>`;
}
const pos = (b) => {
  return `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`;
};
function groupFrame(s, u, b, inner, position) {
  const t = b.node,
    name = t?.name || "Ungrouped",
    type = t?.groupType || (t ? "Team" : "Agents"),
    summary = b.summary && b.count,
    selected = u.selected === b.id;
  return `<article aria-label="${e(name)}" class="group-frame ${b.nested ? "container-frame" : ""} ${t?.color || "gold"} ${selected ? "chosen" : ""}" style="${pos(position)}" data-frame="${e(b.id)}"><div class="group-head" ${t ? 'data-drag="' + e(b.id) + '"' : ""}>
    <button class="group-title" ${t ? 'data-drag="' + e(b.id) + '"' : ""} data-action="select" data-id="${e(b.id)}"><i>${icon(t ? groupIcon(t) : "people")}</i><b>${e(name)}</b>${summary ? "" : `<small>${e(type)}</small>`}</button>
    <div class="group-meta">${t && u.page === "map" ? btn("group-palette", "Add inside " + name, "plus", "group-add", b.id, true) : ""}${b.nested ? btn("focus", count(b.nested, "group"), "layers", "subgroup-link", b.id) : ""}${!b.summary && (b.tiles.length || !b.nested) ? `<span class="group-count" title="${count(b.tiles.length, "member")}">${icon("agent")}${b.tiles.length}</span>` : ""}</div></div>
    ${summary ? `<button class="group-summary" data-action="focus" data-id="${e(b.id)}" aria-label="Open ${e(name)}"><span>${[b.summary.groups && count(b.summary.groups, "group"), count(b.summary.people, "agent")].filter(Boolean).join(" · ")}</span>Open ${e(type.toLowerCase())} ${icon("right")}</button>` : ""}
    ${!b.count ? btn("new-person", "Add a member", "plus", "blank-group", b.id) : ""}${t ? handles(b, name) : ""}${inner}</article>`;
}
function actor(s, u, b) {
  const p = b.node,
    id = e(p.id),
    lead = b.group.node?.leadId === p.id;
  return `<div class="actor ${tone(s, p)} ${p.id === u.selected ? "chosen" : ""}" data-node="${id}" style="${pos(b)}">
    <button class="actor-select" data-drag="${id}" data-action="select" data-id="${id}" aria-label="Inspect ${e(p.name)}">
    <span class="actor-image">${avatar(s, p)}${lead ? '<i class="lead-marker" title="Group lead">◆</i>' : ""}</span><b>${e(p.name)}</b><small>${e(p.role || "Agent")}</small></button>
    ${handles(b, p.name)}</div>`;
}
function sharedActor(s, b) {
  return `<button class="shared-node ${tone(s, b.node)}" style="${pos(b)}" data-shared="${e(b.group.id + "/" + b.id)}" data-action="select" data-id="${e(b.id)}">${avatar(s, b.node)}<span><b>${e(b.node.name)}</b><small>Shared member</small></span>${icon("relation")}</button>`;
}
function framesView(s, u, scene) {
  const html = new Map(),
    roots = [];
  // Build inside out so arbitrary group depth does not depend on the call stack.
  for (let i = scene.frames.length - 1; i >= 0; i--) {
    const frame = scene.frames[i];
    const visibleParent = frame.parent && scene.byId.has(frame.parent.id);
    const inner =
      frame.tiles.map((t) => (t.shared ? sharedActor(s, t) : actor(s, u, t))).join("") +
      frame.children.map((f) => html.get(f.id)).join("");
    const markup = groupFrame(s, u, frame, inner, visibleParent ? frame : { ...frame, ...absolute(frame) });
    html.set(frame.id, markup);
    if (!visibleParent) roots.push(markup);
  }
  return roots.reverse().join("");
}
export function mapContent(s, u, scene) {
  return `<div class="viewport ${u.tool === "pan" ? "pan-mode" : ""}" tabindex="0" aria-label="Project node editor"><div class="world">
    ${framesView(s, u, scene)}
    <svg class="wires" aria-hidden="true" width="1" height="1"></svg><div class="wire-labels">${scene.edges
      .filter((v) => v.rel)
      .map(
        ({ rel }) =>
          `<button class="wire-label" data-action="edit-relation" data-id="${e(rel.id)}" aria-label="Edit ${e(rel.type)} relationship" title="${e(entity(s, rel.from).name)} → ${e(rel.type)} → ${e(entity(s, rel.to).name)}">${e(rel.type)}<span>›</span></button>`,
      )
      .join("")}</div></div></div>
    ${!scene.frames.length ? `<div class="empty-canvas"><i>${icon("nodes")}</i><h2>Empty canvas</h2>${btn("shelf", "Add your first node", "plus", "button outline")}</div>` : ""}`;
}
