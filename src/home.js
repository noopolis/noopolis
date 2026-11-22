import { avatar, btn, groupIcon } from "./elements.js";
import { brand, esc as e, icon } from "./visuals.js";
import { pageUrl } from "./routes.js";
const link = (page, label, cls = "") => `<a class="${cls}" href="${e(pageUrl(page))}">${e(label)}${icon("arrow")}</a>`;
function preview(s) {
  const occupied = s.teams.filter((g) => s.people.some((p) => p.teamIds.includes(g.id)));
  const parentId = occupied[0]?.parentId;
  const groups = occupied.filter((g) => g.parentId === parentId).slice(0, 2);
  const parent = s.teams.find((g) => g.id === parentId) || s;
  return `<a class="home-preview" href="${e(pageUrl("map"))}" aria-label="Open ${e(s.name)} on the canvas"><span class="preview-name">${icon("nodes")}${e(parent.name)}</span><div class="preview-tree">${
    groups.length
      ? groups
          .map(
            (g) =>
              `<div class="preview-group ${e(g.color)}"><strong>${icon(groupIcon(g))}${e(g.name)}</strong><div>${s.people
                .filter((p) => p.teamIds.includes(g.id))
                .slice(0, 3)
                .map((p) => `<div class="preview-agent">${avatar(s, p)}<b>${e(p.name)}</b></div>`)
                .join("")}</div></div>`,
          )
          .join("")
      : '<span class="preview-empty">Open canvas to add a group</span>'
  }</div><span class="preview-caption">${icon("pointer")}Explore the canvas</span></a>`;
}
export function home(data, s) {
  return `<div class="landing"><header><a href="${e(pageUrl("home"))}" class="brand">${brand}<b>Noopolis</b></a><nav>${link("library", "Library")}${link("map", "Open canvas", "home-nav-primary")}</nav></header>
  <main><section class="home-hero"><div><h1>Build a society<br>of <em>agents.</em></h1><p>Give agents a voice, bring them into teams, and map how they work together.</p><div class="hero-actions">${link("map", "Open canvas", "button coral-action")}${link("library", "Browse library", "button outline")}</div></div>${preview(s)}</section>
  <section class="saved-societies"><header><div><h2>Your societies</h2><p>Saved in this browser</p></div><div>${btn("import", "Open design", "open", "button subtle")}${btn("new-society", "New society", "plus", "button outline")}</div></header><div class="society-grid">${data.societies.map((v) => `<button class="society-card" data-action="open-society" data-id="${e(v.id)}"><i>${icon("globe")}</i><span><b>${e(v.name)}</b><small>${v.teams.length} groups · ${v.people.length} agents</small></span>${icon("arrow")}</button>`).join("")}</div></section></main></div>`;
}
