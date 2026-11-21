import { children, entity, kind, tone } from "./model.js";
import { esc as e, icon, emblem } from "./visuals.js";
import { btn, count, kicker, avatar } from "./elements.js";

function item(s, n) {
  return `<button class="item" data-action="select" data-id="${e(n.id)}">${n.teamIds ? avatar(s, n) : '<span class="avatar ' + tone(s, n) + '">' + icon("team") + "</span>"}<span><b>${e(n.name)}</b><small>${e(n.role || "Team")}</small></span>${icon("right")}</button>`;
}
export function catalogue(s, data, u) {
  const people = u.page === "people",
    title = people ? "People" : "Team library";
  const filtered = s.people.filter((p) => (p.name + " " + p.role).toLowerCase().includes(u.query.toLowerCase()));
  const content = people
    ? `<label class="search-box">${icon("search")}<input id="people-query" placeholder="Find a person or role" value="${e(u.query)}"></label><div class="people-grid">${filtered.map((p) => `<button class="directory-card ${p.id === u.selected ? "is-selected" : ""}" data-action="select" data-id="${e(p.id)}">${avatar(s, p)}<b>${e(p.name)}</b><span>${e(p.role || "Person")}</span><small>${e(p.teamIds.map((id) => entity(s, id)?.name).join(" · "))}</small></button>`).join("") || "<p>No people match this search.</p>"}</div>`
    : data.favourites.length
      ? `<div class="library-grid">${data.favourites.map((f) => `<article class="template-card">${emblem(f.teams.find((t) => t.id === f.root)?.color || "blue")}<div><h3>${e(f.name)}</h3><p>${count(f.teams.length, "team")} · ${count(f.people.length, "person", "people")}</p>${btn("use-template", "Add copy", "plus", "button soft", f.id)} ${btn("remove-template", "Remove favourite", "x", "", f.id, true)}</div></article>`).join("")}</div>`
      : `<div class="empty-state">${icon("star")}<h3>Save a team you want to reuse.</h3><p>Select a team on the map and use its star to keep a copy here.</p>${btn("page", "Open society map", "map", "button soft", "map")}</div>`;
  return `<section class="panel directory"><div class="panel-head"><h2>${icon(people ? "people" : "library")}${title}</h2>${people ? btn("new-person", "Add person", "plus", "small-action") : ""}</div><div class="directory-body">${content}</div></section>`;
}
export function inspector(s, data, u) {
  const n = entity(s, u.selected) || s,
    type = kind(s, n),
    isTeam = type === "team",
    isPerson = type === "person";
  const rels = s.relations.filter((r) => r.from === n.id || r.to === n.id);
  const saved = data.favourites.some((f) => f.source === s.id + "/" + n.id);
  const tabs = [["about", "Overview"], ["relations", "Relations"], ...(isPerson ? [["memory", "Memory"]] : [])];
  const editAction = isTeam ? "edit-team" : isPerson ? "edit-person" : "edit-society";
  return `<aside class="inspector panel" id="inspector"><div class="inspector-top">${kicker("Inspector")}
    ${isTeam ? btn("favourite", saved ? "Update or remove favourite" : "Save favourite", "star", "star " + (saved ? "on" : ""), n.id, true) : icon(isPerson ? "person" : "org")}</div>
    <div class="inspector-title"><span class="type-chip ${tone(s, n)}"><i class="dot"></i>${type}</span><h2>${e(n.name)}</h2>
    <p>${e(isPerson ? n.role : n.description)}</p></div>
    <div class="tabs">${tabs.map(([id, title]) => btn("tab", title, "", u.tab === id ? "current" : "", id)).join("")}</div>
    <div class="inspect-content">${u.tab === "relations" ? relationshipList(s, n, rels) : u.tab === "memory" && isPerson ? memoryView(n, u) : overview(s, n, type)}</div>
    <div class="inspect-foot">${btn(editAction, "Edit " + (isPerson ? "profile" : type), "edit", "button soft", n.id)}</div></aside>`;
}
function overview(s, n, type) {
  if (type === "person")
    return `<section>${kicker("Storyline")}<p>${e(n.story || "Add a backstory to this profile.")}</p></section>
    <section>${kicker("Current goal")}<p>${e(n.goal || "No goal added.")}</p></section>
    <section>${kicker("Memberships")}${n.teamIds.map((id) => item(s, entity(s, id))).join("") || item(s, s)}</section>
    <section>${kicker("Instructions")}<p>${e(n.instructions || "No instructions added.")}</p></section>
    ${n.tools.length ? `<section>${kicker("Tools")}<p>${e(n.tools.map((t) => t.name).join(", "))}</p></section>` : ""}`;
  const group = children(s, n.id);
  return `<section><div class="section-line">${kicker(type === "society" ? "Teams and people" : "Members")}<span class="number">${group.length}</span>${btn("new-person", "Add a member", "plus", "right-action", n.id, true)}</div>
    <div class="member-list">${group.map((m) => item(s, m)).join("") || '<p class="muted">Add the first member.</p>'}</div></section>
    ${type === "team" ? `<section>${kicker("Team dynamics")}<p>${e(n.dynamics || "Add a working agreement for this team.")}</p><div class="mode-chip">${icon(n.mode === "hierarchical" ? "map" : "people")}${e(n.mode === "hierarchical" ? "Led by " + (entity(s, n.leadId)?.name || "member") : "Peer-led team")}</div></section>` : ""}`;
}
function relationshipList(s, n, rels) {
  return `<section>${kicker("Relationships")}${rels.map((r) => `<button class="tie-row" data-action="edit-relation" data-id="${e(r.id)}"><small>${e(entity(s, r.from)?.name)} · ${e(r.type)}</small><b>${e(entity(s, r.to)?.name)}</b>${r.note ? "<p>" + e(r.note) + "</p>" : ""}</button>`).join("") || "<p>No relationships recorded.</p>"}
  ${btn("new-relation", "Add relationship", "plus", "small-action", n.id)}</section>`;
}
function memoryView(n, u) {
  const record = u.memories.get(u.societyId + "/" + n.id);
  return `<section>${kicker("Mneme recall")}${record ? `<div class="memory-scope">${icon("memory")}${e(record.scope)}</div><p class="muted">${e(record.source)}</p>${record.sections.map((b) => `<article class="memory-entry"><b>${e(b.heading)}</b><p>${e(b.text)}</p></article>`).join("") || "<p>No recalled sections.</p>"}` : `<p>Open a prepared Mneme memory packet for <b>${e(n.mnemeId || n.id)}</b> to see what this person could recall.</p>`}
  ${btn("memory-file", record ? "Open another packet" : "Open memory packet", "open", "button soft", n.id)}</section>`;
}
