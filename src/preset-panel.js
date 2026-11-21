import { btn, count, groupIcon, actorPortrait } from "./elements.js";
import { esc as e, icon } from "./visuals.js";
import { presets, presetParent } from "./presets.js";

const rootOf = (f) => f.teams.find((t) => t.id === f.root);
const organization = (f) => rootOf(f)?.groupType === "Organization";
function destinations(s) {
  const names = new Map([[null, ""]]),
    byId = new Map(s.teams.map((t) => [t.id, t]));
  const path = (t) => {
    const chain = [];
    let next = t;
    while (next && !names.has(next.id)) {
      chain.push(next);
      next = byId.get(next.parentId);
    }
    let label = next ? names.get(next.id) : "";
    for (const part of chain.reverse()) {
      label = label ? label + " / " + part.name : part.name;
      names.set(part.id, label);
    }
    return names.get(t.id);
  };
  const seen = new Map();
  return [
    [s.id, s.name],
    ...s.teams.map((t) => {
      const label = path(t),
        n = (seen.get(label) || 0) + 1;
      seen.set(label, n);
      return [t.id, n === 1 ? label : label + " (" + n + ")"];
    }),
  ];
}

export function bindPresetPanel(app, u) {
  app.addEventListener("change", (event) => {
    if (event.target.id === "preset-parent") u.presetParent = event.target.value;
  });
  app.addEventListener("dragstart", (event) => {
    const card = event.target.closest("[data-preset]");
    if (!card || !event.dataTransfer) return;
    event.dataTransfer.setData("application/x-noopolis", "preset:" + card.dataset.preset);
    event.dataTransfer.effectAllowed = "copy";
  });
}

function preview(f, root) {
  const teams = f.teams.filter((t) => t.parentId === root.id);
  if (teams.length)
    return `<div class="preset-preview tree-preview" aria-label="Subgroups">
    <i class="tree-root ${e(root.color)}">${icon(groupIcon(root))}</i><div class="tree-branches">${teams
      .slice(0, 3)
      .map((t) => `<span class="tree-branch ${e(t.color)}"><i>${icon(groupIcon(t))}</i><b>${e(t.name)}</b></span>`)
      .join("")}</div></div>`;
  return `<div class="preset-preview cast-preview">${f.people
    .slice(0, 4)
    .map(
      (p) =>
        `<span title="${e(p.name)} · ${e(p.role)}"><i class="mini-face ${p.id === root.leadId ? "lead" : ""}">${actorPortrait(p)}</i><b>${e(p.name.split(/\s+/)[0])}</b></span>`,
    )
    .join("")}${f.people.length > 4 ? `<small>+${f.people.length - 4}</small>` : ""}</div>`;
}
function templateCard(f, saved) {
  const root = rootOf(f);
  if (!root) return "";
  const children = f.teams.length - 1;
  const counts = [
    ...(children ? [count(children, "subgroup")] : []),
    count(f.people.length, "person", "people"),
    count(f.relations.length, "tie"),
  ];
  const roles = new Map();
  for (const p of f.people) {
    const role = p.role || "Member";
    roles.set(role, (roles.get(role) || 0) + 1);
  }
  const roleList = [...roles].map(([r, n]) => (n > 1 ? n + " × " : "") + e(r)).join(" · ");
  return `<article class="preset-card ${e(root.color)}" draggable="true" data-preset="${e(f.id)}" aria-label="${e(f.name)}">
    ${preview(f, root)}<div class="preset-info"><div class="preset-name"><h3>${e(f.name)}</h3>${saved ? btn("remove-template", "Remove " + f.name + " from saved presets", "x", "", f.id, true) : ""}</div>
    ${root.description ? `<p>${e(root.description)}</p>` : ""}<div class="preset-counts">${counts.join(" · ")}</div>
    <details><summary>Roles and dynamics</summary>${roleList ? "<p>" + roleList + "</p>" : ""}${root.dynamics ? "<p>" + e(root.dynamics) + "</p>" : ""}</details>
    ${f.id === "preset-local-newsroom" ? '<a class="preset-bulletin" href="?example=bulletin">Explore bulletin distribution ' + icon("arrow") + '</a>' : ""}
    ${btn("use-template", "Add to canvas", "plus", "button preset-add", f.id)}</div></article>`;
}

export function presetPanel(data, s, u) {
  const sections = [
    ["organizations", "Organizations", presets.filter(organization)],
    ["teams", "Teams", presets.filter((f) => !organization(f))],
    ["saved", "Saved", data.favourites],
  ];
  const tab = u.presetTab || "organizations",
    visible = sections.find(([id]) => id === tab)[2];
  const parent = presetParent(s, u),
    groups = destinations(s);
  return `<aside class="inspector preset-panel" aria-label="Preset library"><header class="inspect-bar"><div>${icon("library")}<b>Preset library</b></div>${btn("page", "Close presets", "x", "", "map", true)}</header>
    <div class="preset-filters" role="group" aria-label="Preset categories">${sections.map(([id, label, items]) => `<button data-action="preset-tab" data-id="${id}" aria-pressed="${id === tab}" class="${id === tab ? "chosen" : ""}">${label}<small>${items.length}</small></button>`).join("")}</div>
    <div class="preset-list">${visible.map((f) => templateCard(f, tab === "saved")).join("") || `<div class="preset-empty">${icon("star")}<h3>Keep your own presets</h3><p>Star a group, or save a whole society from its menu.</p></div>`}</div>
    <div class="preset-destination"><label for="preset-parent">Add inside</label><select id="preset-parent">${groups.map(([id, name]) => `<option value="${id === s.id ? "" : e(id)}" ${id === (parent || s.id) ? "selected" : ""}>${e(name)}</option>`).join("")}</select><p>Or drag a preset onto the canvas.</p></div></aside>`;
}
