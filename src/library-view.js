import { catalog, assetKinds } from "./catalog.js";
import { assetCard } from "./catalog-ui.js";
import { presets } from "./presets.js";
import { societyPresets, reusableProjects, templateType } from "./projects.js";
import { btn } from "./elements.js";
import { templateCard, destinations } from "./preset-panel.js";
import { esc as e, icon } from "./visuals.js";
import { worldPackages } from "./simulation.js";
import { skinCatalog } from "./scene-kind.js";

const categories = [
  ["societies", "Societies", "globe"],
  ["organizations", "Organizations", "org"],
  ["teams", "Teams", "people"],
  ["families", "Families", "home"],
  ["skins", "Visual skins", "layers"],
  ["simulation", "Simulation packages", "globe"],
  ["server", "MCP servers", "code"],
  ["toolset", "Toolsets", "layers"],
  ["bundle", "Tool bundles", "library"],
  ["personality", "Personalities", "person"],
  ["memory", "Starting memories", "memory"],
  ["saved", "Saved presets", "star"],
];
export function libraryView(data, s, u) {
  const assets = catalog(data);
  const category = categories.find(([id]) => id === u.presetTab) || categories[1];
  const [tab, label] = category;
  const collections = Object.fromEntries(categories.map(([id]) => [id, assets.filter((a) => a.kind === id)]));
  collections.societies = [...societyPresets, ...data.favourites.filter((f) => f.societyPreset)];
  collections.organizations = presets.filter(
    (f) => f.teams.find((t) => t.id === f.root)?.groupType === "Organization",
  );
  const own = reusableProjects(data, s?.id);
  collections.societies.push(...own.filter((p) => templateType(p) === "society"));
  collections.families = [...presets, ...own].filter(
    (f) => f.teams.find((t) => t.id === f.root)?.groupType === "Household",
  );
  collections.teams = [...presets, ...own].filter(
    (f) => templateType(f) === "team" && !collections.families.includes(f),
  );
  collections.organizations.push(...own.filter((p) => templateType(p) === "organization"));
  collections.saved = data.favourites;
  collections.skins = skinCatalog;
  collections.simulation = worldPackages;
  const items = collections[tab];
  const menu = categories
    .map(
      ([key, name, sym]) =>
        `<button type="button" data-action="preset-tab" data-id="${key}" aria-pressed="${tab === key}" class="${key === tab ? "chosen" : ""}">${icon(sym)}<span>${name}</span><small>${collections[key].length}</small></button>`,
    )
    .join("");
  const target = u.presetParent ?? u.focus;
  const destination = !s
    ? ""
    : '<label class="library-target">' +
      (tab === "skins" ? "Apply skin to" : "Add groups inside") +
      ' <select id="preset-parent">' +
      destinations(s)
        .filter(([id]) => !s.rootGroupId || id !== s.id)
        .map(
          ([id, name]) =>
            `<option value="${e(id === s.id ? "" : id)}" ${id === (target || s.id) ? "selected" : ""}>${e(name)}</option>`,
        )
        .join("") +
      "</select></label>";
  const list = items
    .map((v) =>
      tab === "simulation"
        ? `<article class="preset-card"><div class="preset-info"><h3>${e(v.name)}</h3><p>${e(v.description)}</p>${s ? btn("world-package", "Add to simulation", "plus", "button preset-add", v.id) : ""}</div></article>`
        : tab === "skins"
        ? `<article class="preset-card"><div class="preset-info"><h3>${icon(v.icon)} ${e(v.name)}</h3><p>${e(v.description)}</p>${s ? btn("apply-skin", "Apply skin", "layers", "button preset-add", v.id) : ""}</div></article>`
        : v.kind
          ? assetCard(v, !!s)
          : templateCard(v, tab === "saved", !s ? templateType(v) : tab === "societies" ? "society" : null),
    )
    .join("");
  const create = assetKinds[tab]
    ? btn("create-asset", "New " + assetKinds[tab].toLowerCase(), "plus", "button outline", tab)
    : "";
  const intro =
    tab === "simulation" ? "Add variables and generators to a project’s Simfile." : tab === "skins"
      ? "Choose how to draw a project or one of its groups."
      : tab === "server"
        ? "Connect a running MCP service. Edit a starter’s endpoint to match your service."
        : tab === "toolset"
          ? "Choose the tools a group can use from one or more servers."
          : tab === "bundle"
            ? "Combine reusable toolsets for a role or a group."
            : tab === "memory"
              ? "Give an agent a starting MEMORY.md document."
              : tab === "personality"
                ? "Give an agent a reusable voice and working style."
                : tab === "societies"
                  ? "Open a fresh, independent copy of a complete society."
                  : tab === "saved"
                    ? "Reuse the groups and societies you have saved."
                    : s
                      ? "Add a ready-made group to your society."
                      : "Start a project from a ready-made group.";
  return `<section class="library-page"><header class="library-head"><div>${icon("library")}<h1>Library</h1></div><p>Reusable pieces for your society</p></header><div class="collection-layout"><nav aria-label="Library categories" class="collection-tabs">${menu}</nav><div class="collection-content"><header><div><h2>${label}</h2><p>${intro}</p></div>${create}</header>${!assetKinds[tab] && !["societies", "simulation"].includes(tab) ? destination : ""}<div class="collection-grid">${list || "<p>Star a group or save a society from its menu to keep a preset here.</p>"}</div></div></div></section>`;
}
