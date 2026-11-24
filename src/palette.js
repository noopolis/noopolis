import { catalog, assetKinds } from "./catalog.js";
import { projectKinds, projectRoot, projectTemplates, templateType } from "./projects.js";
import { destinations } from "./preset-panel.js";
import { pageUrl } from "./routes.js";
import { btn, count } from "./elements.js";
import { icon, esc as e } from "./visuals.js";
import { societyPreview } from "./society-preview.js";
import { worldPackages } from "./simulation.js";
import { skinCatalog } from "./scene-kind.js";

function entry(action, id, name, detail, symbol, drag, search = "", society) {
  const payload = drag ? ` draggable="true" data-${drag}="${e(drag === "new" ? action : id)}"` : "";
  const illustration = society ? societyPreview(society) : "<i>" + icon(symbol) + "</i>";
  return `<button type="button" class="palette-entry" data-action="${action}" data-id="${e(id)}"${payload} data-match="${e((name + " " + detail + " " + search).toLowerCase())}">
    ${illustration}<span><strong>${e(name)}</strong><small>${e(detail)}</small></span>${icon("plus")}</button>`;
}

export function componentPalette(data, s, u) {
  const parent = u.presetParent ?? u.focus,
    target = !parent || parent === s.id ? projectRoot(s).id : parent;
  const sections = {
    Nodes: [
      entry("new-person", target, "Agent", "Profile, prompts and runtime", "agent", "new", "person actor"),
      entry("new-team", target, "Group", "Team, organization, household or circle", "layers", "new"),
      entry(
        "new-relation",
        "",
        "Relationship",
        "A directed tie between two members",
        "relation",
        "",
        "connection",
      ),
    ],
    Societies: [],
    Organizations: [],
    Teams: [],
    Families: [],
    "My projects": [],
    "Saved presets": [],
    Infrastructure: [],
    "Simulation packages": worldPackages.map((item) => entry("world-package", item.id, item.name, item.description, "globe")),
    Profiles: [],
    "Visual skins": skinCatalog.map((skin) =>
      entry("apply-skin", skin.id, skin.name, skin.description, skin.icon, "skin-item"),
    ),
  };
  const titles = { society: "Societies", organization: "Organizations", team: "Teams" };
  for (const p of projectTemplates(data, s.id)) {
    const type = templateType(p);
    const family = p.teams.find((t) => t.id === p.root)?.groupType === "Household";
    const section = p.id.startsWith("project:")
      ? "My projects"
      : data.favourites.some((f) => f.id === p.id)
        ? "Saved presets"
        : family
          ? "Families"
          : titles[type];
    const detail = (family ? "Household" : projectKinds[type].name) + " · " + count(p.people.length, "agent");
    sections[section].push(
      entry(
        "use-template",
        p.id,
        p.name,
        detail,
        family ? "home" : projectKinds[type].icon,
        "preset",
        p.teams.find((t) => t.id === p.root)?.description || "",
        p.societyPreset,
      ),
    );
  }
  for (const a of catalog(data)) {
    const profile = ["memory", "personality"].includes(a.kind);
    sections[profile ? "Profiles" : "Infrastructure"].push(
      entry(
        "assign-asset",
        a.id,
        a.name,
        assetKinds[a.kind],
        { server: "code", toolset: "layers", bundle: "library", memory: "memory", personality: "person" }[a.kind],
        "asset",
        a.description,
      ),
    );
  }
  const filled = Object.entries(sections).filter(([, items]) => items.length);
  return `<aside class="inspector component-palette" aria-label="Component library">
    <header class="inspect-bar"><div>${icon("library")}<b>Add to canvas</b></div>${btn("shelf", "Close library", "x", "", "", true)}</header>
    <div class="palette-filters"><label class="palette-search">${icon("search")}<input type="search" id="component-search" aria-label="Search components" placeholder="Search components…" autocomplete="off"></label>
      <select id="component-category" aria-label="Component category"><option>All components</option>${filled.map(([k]) => `<option>${e(k)}</option>`).join("")}</select></div>
    <div class="palette-results">${filled.map(([k, items]) => `<section data-section="${e(k)}"><h3>${e(k)}</h3>${items.join("")}</section>`).join("")}
      <p class="no-matches" hidden>No matching components.</p></div>
    <footer class="palette-footer"><label><span data-palette-target>Add groups inside</span><select id="preset-parent">${destinations(
      s,
    )
      .filter(([id]) => !s.rootGroupId || id !== s.id)
      .map(([id, name]) => `<option value="${e(id)}" ${id === target ? "selected" : ""}>${e(name)}</option>`)
      .join("")}</select></label>
    <a href="${e(pageUrl("library"))}">Manage library ${icon("arrow")}</a></footer></aside>`;
}

export function bindPalette(app, u) {
  function filter() {
    const search = app.querySelector("#component-search"),
      category = app.querySelector("#component-category");
    if (!search || !category) return;
    app.querySelector("[data-palette-target]").textContent =
      category.value === "Visual skins" ? "Apply skin to" : "Add groups inside";
    const query = search.value.trim().toLowerCase();
    let hits = 0;
    for (const section of app.querySelectorAll("[data-section]")) {
      let matched = false;
      for (const row of section.querySelectorAll("[data-match]")) {
        row.hidden =
          (category.selectedIndex !== 0 && category.value !== section.dataset.section) ||
          !row.dataset.match.includes(query);
        if (!row.hidden) {
          matched = true;
          hits++;
        }
      }
      section.hidden = !matched;
    }
    app.querySelector(".no-matches").hidden = hits > 0;
  }
  app.addEventListener("input", (event) => {
    if (event.target.id === "component-search") filter();
  });
  app.addEventListener("change", (event) => {
    if (event.target.id === "component-category") filter();
    if (event.target.id === "preset-parent") {
      u.presetParent = event.target.value;
      for (const b of app.querySelectorAll(".palette-entry[data-new]")) b.dataset.id = u.presetParent;
    }
  });
  app.addEventListener("keydown", (event) => {
    if (!event.target.closest(".component-palette") || event.target.tagName === "SELECT") return;
    const results = [...app.querySelectorAll(".palette-entry:not([hidden])")];
    if (event.target.id === "component-search" && event.key === "Enter") {
      event.preventDefault();
      results[0]?.click();
    } else if (["ArrowDown", "ArrowUp"].includes(event.key) && results.length) {
      event.preventDefault();
      const next = results.indexOf(event.target) + (event.key === "ArrowDown" ? 1 : -1);
      results[Math.max(0, Math.min(results.length - 1, next))].focus();
    }
  });
}
