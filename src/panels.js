import { roomSummaries } from "./rooms.js";
import { toolsPanel } from "./catalog-ui.js";
import { runtimeLabel, runtimeName, memorySettings } from "./agent-settings.js";
import { bulletinUrl } from "./routes.js";
import { routineView } from "./routine.js";
import { children, descendants, entity, kind, portraitOf, tone, traitsOf } from "./model.js";
import { esc as e, icon, drawIcons } from "./visuals.js";
import { drawRobotAvatars } from "./robot-avatars.js";
import { btn, count, kicker, avatar, groupIcon, actorPortrait } from "./elements.js";

function item(s, n) {
  return `<button class="member-row" data-action="select" data-id="${e(n.id)}">${n.teamIds ? avatar(s, n) : `<i class="group-glyph ${tone(s, n)}">${icon(n === s ? "globe" : groupIcon(n))}</i>`}<span><b>${e(n.name)}</b><small>${e(n.role || n.groupType || (n === s ? "Society" : "Team"))}</small></span>${icon("right")}</button>`;
}
export function peopleDirectory(s, u) {
  const roster = s.people.filter((p) => (p.name + " " + p.role).toLowerCase().includes(u.query.toLowerCase()));
  const cards = roster
    .map(
      (p) =>
        `<button class="directory-card ${p.id === u.selected ? "is-selected" : ""}" data-action="select" data-id="${e(p.id)}">${avatar(s, p)}<b>${e(p.name)}</b><span>${e(p.role || "Person")}</span><small>${e(p.teamIds.map((id) => entity(s, id)?.name).join(" · "))}</small></button>`,
    )
    .join("");
  return `<section class="directory"><header><div><h1>People</h1><p>${count(s.people.length, "person", "people")} in ${e(s.name)}</p></div>${btn("new-person", "Add person", "plus", "button coral-action", s.id)}</header>
    <label class="search-box">${icon("search")}<input id="people-query" aria-label="Find a person or role" placeholder="Find a person or role" value="${e(u.query)}"></label><div class="people-grid">${cards || "<p>No matching people.</p>"}</div></section>`;
}
export function refreshInspector(app, s, data, u) {
  const shell = app.querySelector(".shell");
  shell.querySelector(".inspector")?.remove();
  shell.classList.toggle("inspect-open", u.inspectorOpen);
  shell.classList.toggle("show-mobile-inspector", u.mobileInspector);
  if (u.inspectorOpen) {
    shell.insertAdjacentHTML("beforeend", inspector(s, data, u));
    const sheet = shell.querySelector("#inspector");
    drawIcons(sheet);
    drawRobotAvatars(sheet);
  }
}

export function inspector(s, data, u) {
  const n = entity(s, u.selected) || s,
    type = kind(s, n),
    person = type === "person",
    team = type === "team";
  const rels = s.relations.filter((r) => r.from === n.id || r.to === n.id);
  const saved = data.favourites.some((f) => f.source === s.id + "/" + n.id);
  const tabs = [
    ["about", person ? "Profile" : "Overview"],
    ["relations", "Ties"],
    ["tools", "Tools"],
    ...(person
      ? [
          ["routine", "Routine"],
          ["memory", "Memory"],
        ]
      : []),
  ];
  const actions =
    (team
      ? btn(
          "favourite",
          saved ? "Update or remove saved preset" : "Save group as preset",
          "star",
          saved ? "starred" : "",
          n.id,
          true,
        )
      : "") + btn("close-inspector", "Close inspector", "x", "", "", true);
  const idx = person ? portraitOf(n) : -1;
  const group = team ? n : s.teams.find((t) => n.teamIds?.[0] === t.id);
  return `<aside class="inspector" id="inspector" data-entity="${e(u.selected)}" data-tab="${e(u.tab)}" aria-label="Inspector"><header class="inspect-bar"><div>${icon(person ? "person" : team ? "layers" : "globe")}<b>${person ? "Character sheet" : team ? "Group sheet" : "Society sheet"}</b></div><div>${actions}</div></header>
    <div class="inspect-scroll"><div class="identity ${person ? "character" : "group-identity"} ${group?.color || "gold"}" data-look="${idx}">
    ${person ? `<div class="hero-art">${actorPortrait(n)}</div><div class="hero-shade"></div><div class="hero-diamond" aria-hidden="true">${icon("diamond")}</div>` : `<i class="hero-glyph">${icon(team ? groupIcon(n) : "globe")}</i>`}
    <div class="identity-name"><h2>${e(n.name)}</h2><p>${e(person ? n.role || "Person" : team ? n.groupType || "Team" : "Society")}</p></div></div>
    <div class="tabs" aria-label="Inspector sections">${tabs.map(([id, label]) => `<button data-action="tab" data-id="${id}" class="${u.tab === id ? "current" : ""}">${label}${id === "relations" ? `<small>${rels.length}</small>` : ""}</button>`).join("")}</div>
    <div class="inspect-content">${u.tab === "tools" ? toolsPanel(s, n) : u.tab === "relations" ? relationshipList(s, n, rels) : u.tab === "memory" && person ? memoryView(n, u) : u.tab === "routine" && person ? routineView(n) : overview(s, n, type, u.folder)}</div></div>
    <footer class="inspect-foot">${btn(team ? "edit-team" : person ? "edit-person" : "edit-society", person ? "Edit profile" : team ? "Edit group" : "Edit society", "settings", "button outline", n.id)}</footer></aside>`;
}
function distribution(s, n, folder) {
  const source = folder?.outlets;
  const scope = descendants(s, n.id);
  const groups = [s, ...s.teams].filter((g) => n === s || scope.has(g.id));
  const authored = groups.flatMap((g) => roomSummaries(g.networks, g.id));
  const imported = (source || []).filter((r) => n === s || scope.has(r.teamId));
  const unique = new Map([...imported, ...authored].map((r) => [JSON.stringify([r.teamId, r.network, r.room]), r]));
  const rooms = [...unique.values()];
  if (!rooms.length && n !== s && n.groupType !== "Organization") return "";
  const rows = rooms.map((r) => {
    const groupMembers = children(s, r.teamId);
    const members = r.members.map((id) => {
      const member = groupMembers.find((m) => m.id === id);
      return member && member.name !== id ? member.name + " (" + id + ")" : id;
    });
    const access =
      r.visibility === "public" && r.publicRead === true
        ? "Anonymous readers can open the history."
        : r.visibility === "private"
          ? "Private room. Readers need access."
          : r.visibility === "public"
            ? "Public room. Reader access depends on the server."
            : "Reader access follows the server’s room policy.";
    return `<div class="outlet-room"><b>#${e(r.room)}</b><small>${e(r.network)} · ${e(entity(s, r.teamId)?.name || r.teamId)}</small>
      <p>${e(access)}</p>${r.writePolicy ? "<p>Write policy <b>" + e(r.writePolicy) + "</b></p>" : ""}
      ${r.members.length ? "<p>Declared members · " + e(members.join(", ")) + "</p>" : ""}</div>`;
  });
  const list = rows.length > 1 ? `<details><summary>${rows.length} rooms</summary>${rows.join("")}</details>` : rows[0];
  return `<section class="outlet-summary">${kicker("Distribution")}${list || "<p>No Moltnet rooms are declared here.</p>"}
    <a href="${e(bulletinUrl())}">Explore the newsroom bulletin ${icon("arrow")}</a></section>`;
}
function overview(s, n, type, folder) {
  if (type === "person") {
    const traits = traitsOf(n);
    const m = memorySettings(n);
    return `<section class="runtime-summary">${kicker("Agent settings")}<b>${e(runtimeLabel(n))}</b><p>Mneme ${m.enabled ? "on" : "off"} · ${m.dreams ? (runtimeName(n) === "daimon" ? "Dream request every " : "Dreams every ") + e(m.interval) : "Dreaming off"}</p></section>${traits.length ? `<section>${kicker("Personality")}<div class="trait-list">${traits.map((t) => `<span>${e(t)}</span>`).join("")}</div></section>` : ""}
    <section class="goal"><div class="section-label">${icon("target")}${kicker("Current goal")}</div><p>${e(n.goal || "Add a goal in this person’s profile.")}</p></section>
    <section>${kicker("Storyline")}<p>${e(n.story || "Add a storyline in this person’s profile.")}</p></section>
    <section>${kicker("Groups")}${n.teamIds.map((id) => item(s, entity(s, id))).join("") || "<p>Independent</p>"}</section>
    ${n.instructions ? `<section>${kicker("Operating instructions")}<p>${e(n.instructions)}</p></section>` : ""}
    ${n.tools.length ? `<section>${kicker("Tools")}<p>${e(n.tools.map((t) => t.name).join(", "))}</p></section>` : ""}`;
  }
  const group = children(s, n.id);
  return `${n.description ? `<section>${kicker("Purpose")}<p>${e(n.description)}</p></section>` : ""}
    ${
      type === "team"
        ? `<section>${kicker("Group dynamics")}<p>${e(n.dynamics || "Describe how this group works together.")}</p>
    <span class="mode-chip">${icon(n.leadId ? "map" : "people")}${e(n.leadId ? "Led by " + entity(s, n.leadId)?.name : "Peer-led")}</span></section>`
        : ""
    }
    ${type === "society" && s.sourceNotes?.length ? `<section>${kicker("Source folder dependencies")}${s.sourceNotes.map((line) => "<p>" + e(line) + "</p>").join("")}</section>` : ""}
    ${distribution(s, n, folder)}
    <section><div class="section-line">${kicker("Members")}${btn("new-person", "Add member", "plus", "", n.id, true)}</div>${group.map((m) => item(s, m)).join("") || "<p>No members yet.</p>"}</section>
    ${type === "team" ? btn("focus", "Focus on group", "fit", "button outline", n.id) + btn("new-team", "Add subgroup", "plus", "button subtle", n.id) : ""}`;
}
function relationshipList(s, n, rels) {
  return `<section>${kicker("Relationships")}${rels.map((r) => `<button class="tie-row" data-action="edit-relation" data-id="${e(r.id)}"><small>${e(entity(s, r.from)?.name)}<i>→</i>${e(r.type)}</small><b>${e(entity(s, r.to)?.name)}</b>${r.note ? "<p>" + e(r.note) + "</p>" : ""}</button>`).join("") || "<p>No relationships recorded.</p>"}
    ${n.id !== s.id ? btn("new-relation", "Add relationship", "plus", "button outline", n.id) : ""}</section>`;
}
function memoryView(n, u) {
  const record = u.memories.get(u.societyId + "/" + n.id);
  return `<section>${kicker("Mneme recall")}<p>Memory ${memorySettings(n).enabled ? "enabled" : "disabled"} for this agent.</p>${record ? `<div class="memory-scope">${icon("memory")}${e(record.scope)}</div><p>${e(record.source)}</p>${record.sections.map((b) => `<article class="memory-entry"><b>${e(b.heading)}</b><p>${e(b.text)}</p></article>`).join("") || "<p>No recalled sections.</p>"}` : `<p>Open a prepared Mneme memory packet for <b>${e(n.name)}</b> to see what this person could recall.</p>`}
    ${btn("memory-file", record ? "Open another packet" : "Open memory packet", "open", "button outline", n.id)}</section>`;
}
