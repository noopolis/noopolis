import { count, btn } from "./elements.js";
import { workspaceNav } from "./workspace-nav.js";
import { projectKinds, kindOfProject, projectTemplates, templateType } from "./projects.js";
import { folderDismissed } from "./io.js";
import { societyPreview } from "./society-preview.js";
import { esc as e, icon } from "./visuals.js";
import { skinChoices } from "./scene-kind.js";
import { modal, select } from "./forms.js";
import { canalWard, wardPopulation } from "./canal-ward.js";
import { wardAssembly } from "./ward-assembly.js";
import { captureTemplate } from "./templates.js";

export function chooseWardPreset(preset, create) {
  const assembly = preset.id === "preset-ward-assembly";
  if (!assembly && preset.id !== "society-canal-ward") return false;
  modal("Create " + (assembly ? "Canal Ward Assembly" : "Canal Ward"),
    '<label class="field"><span>Households</span><input name="households" type="number" min="1" max="50" step="1" required value="50" aria-describedby="ward-size"></label><p id="ward-size" class="form-note" aria-live="polite"></p>',
    assembly ? "Create organization" : "Create society", (form) => {
      const size = Number(form.get("households"));
      if (assembly) {
        const project = wardAssembly(size);
        create(captureTemplate(project, project.teams[0], preset.id));
      } else {
        const project = canalWard(size);
        create({ ...preset, name: project.name, societyPreset: project });
      }
    });
  const input = document.querySelector('#dialog [name="households"]');
  const output = document.querySelector("#ward-size");
  input.oninput = () => {
    if (!input.validity.valid) { output.textContent = "Choose 1 to 50 households."; return; }
    const residents = wardPopulation(input.valueAsNumber);
    output.textContent = assembly
      ? count(residents, "scripted voice") + " in two hearing rounds." +
        (residents > 128 ? " District panels compile separately and rehearse together." : "")
      : count(residents, "resident") + " across the ward." +
        (residents > 128 ? " Spawnfile supports up to 128 residents in a single compiled organization." : "");
  };
  input.oninput();
  return true;
}

function option(action, id, sym, title, detail, extra = "", illustration = "") {
  return `<button type="button" data-action="${action}" data-id="${e(id)}" class="starter-option ${extra}">
    ${illustration || '<i class="starter-symbol">' + icon(sym) + "</i>"}<span><strong>${e(title)}</strong><small>${e(detail)}</small></span>${icon("right")}</button>`;
}

function projectsSidebar(data, u) {
  const browsing = u.start === "saved";
  const query = u.savedQuery || "";
  const projects = [...data.societies].reverse();
  const active = projects.find((p) => p.id === data.active);
  if (active) {
    projects.splice(projects.indexOf(active), 1);
    projects.unshift(active);
  }
  return `<aside id="project-sidebar" class="welcome-dock ${browsing ? "is-browsing" : ""}" aria-label="Workspace sidebar">
    ${workspaceNav(u, projects.length > 0)}
    <section class="saved-projects" id="saved-projects" aria-labelledby="projects-title">
    <header class="projects-head"><h2 id="projects-title">Your projects</h2>
      ${browsing ? btn("starter", "Close saved projects", "x", "", "welcome", true) : ""}</header>
    ${projects.length || browsing ? `<label class="project-search">${icon("search")}<input id="saved-search" type="search" aria-label="Search saved projects" aria-controls="saved-project-list" placeholder="Search projects" value="${e(query)}" autocomplete="off"></label>` : ""}
    <div class="recent-list" id="saved-project-list">${projects
      .map((p) => {
        const kind = projectKinds[kindOfProject(p)];
        const open = option(
          "open-society",
          p.id,
          kind.icon,
          p.name,
          kind.name + " · " + count(p.people.length, "agent"),
          "recent-project",
        );
        return `<div class="project-row">${open}${btn("delete-project", "Delete " + p.name, "trash", "project-trash", p.id, true)}</div>`;
      })
      .join("")}
    <p class="no-projects" ${projects.length ? "hidden" : ""}>${projects.length ? "No matching projects." : "No saved projects yet."}</p></div>
    <footer class="sidebar-actions">${folderDismissed(u.folder, data) ? btn("reopen-folder", "Reopen folder project", "open", "sidebar-action") : ""}${btn("starter", "New team", "people", "sidebar-action", "team")}${btn("import", "Import project", "open", "sidebar-action")}</footer>
    </section></aside>`;
}

function blankForm(kind) {
  const hint = {
    society: "Bring organizations together in a shared world.",
    organization: "Build an organization you can reuse in other societies.",
    team: "Build a team you can add to an organization or society.",
  };
  return `<form id="blank-project" data-kind="${kind}"><p class="form-hint">${hint[kind]}</p><label class="project-name">${projectKinds[kind].name} name<input name="name" autocomplete="off" placeholder="Untitled ${kind}" maxlength="120"></label>
    ${select("Visual skin", "sceneRenderer", skinChoices, "")}
    <div class="create-actions"><button type="submit" class="button coral-action">${icon("plus")}Create ${kind}</button>
    ${btn("starter", "Choose a preset", "library", "button subtle", "presets")}</div></form>`;
}

function starters(data, type) {
  const items = projectTemplates(data).filter((p) => templateType(p) === type);
  return `<div class="starter-tabs" role="group" aria-label="Preset type">${Object.entries(projectKinds)
    .map(
      ([id, k]) =>
        `<button data-action="starter-type" data-id="${id}" aria-pressed="${id === type}">${e(k.name)}</button>`,
    )
    .join("")}</div>
    <div class="starter-presets ${type === "society" ? "society-presets" : ""}">${
      items
        .map((p) => {
          const root = p.teams.find((t) => t.id === p.root);
          return option(
            "start-template",
            p.id,
            projectKinds[type].icon,
            p.name,
            root.description || count(p.people.length, "agent"),
            root.color,
            p.societyPreset ? societyPreview(p.societyPreset) : "",
          );
        })
        .join("") || "<p>No presets for this type yet.</p>"
    }</div>`;
}

const starts = [
  ["society", "New society", "Build a city of households and organizations."],
  ["organization", "New organization", "Design teams, agents and how they work together."],
  ["presets", "Use a preset", "Start with a newsroom, a summit or a whole neighborhood."],
];
export function welcome(data, u) {
  const type = Object.hasOwn(projectKinds, u.start) ? u.start : null;
  const choosing = type || u.start === "presets";
  const cards = starts.map(([id, label, detail]) =>
    `<button type="button" class="welcome-action start-card ${id}" aria-label="${label}" data-action="starter" data-id="${id}" aria-controls="starter-content">
      <span class="start-art" aria-hidden="true"></span><span class="start-copy"><strong>${label}${icon("right")}</strong><small>${detail}</small></span></button>`,
  ).join("");
  return `${projectsSidebar(data, u)}
    <section class="viewport welcome-canvas" aria-label="Welcome canvas">
    <div id="starter-content" class="welcome-center ${choosing ? "choosing" : ""}">
    ${choosing ? "" : `<header class="canvas-greeting"><h1>Welcome to Noopolis</h1><p>A visual builder for societies of AI agents. Shape the agents and teams in <a href="https://spawnfile.com/" target="_blank" rel="noopener noreferrer" title="Open Spawnfile in a new tab">Spawnfile</a>, and the world they share in <a href="https://simfile.org/" target="_blank" rel="noopener noreferrer" title="Open Simfile in a new tab">Simfile</a>.</p></header>
    <div class="welcome-tools" role="group" aria-label="Start a project">${cards}</div>
    <div class="welcome-secondary"><button type="button" class="welcome-action" data-action="starter" data-id="saved" aria-controls="saved-projects">${icon("open")}Open saved</button></div>`}
    ${choosing ? `<section class="starter-card ${type ? "" : "preset-chooser"}" aria-labelledby="starter-title"><header><h1 id="starter-title" tabindex="-1">${type ? "New " + type : "Choose a preset"}</h1>${btn("starter", "Close chooser", "x", "", "welcome", true)}</header>
      ${type ? blankForm(type) : starters(data, u.starterType)}</section>` : ""}</div>
    </section>`;
}

export function showStarter(id, ui, render, app) {
  const previous = ui.start;
  if (id === "presets" && Object.hasOwn(projectKinds, previous)) ui.starterType = previous;
  ui.start = id;
  ui.savedQuery = "";
  ui.navOpen = false;
  render();
  const target =
    id === "saved"
      ? "#saved-search"
      : id === "presets"
        ? ".starter-tabs [aria-pressed=true]"
        : id === "welcome"
          ? `[data-action="starter"][data-id="${previous}"]`
          : "#blank-project [name=name]";
  const el =
    [...app.querySelectorAll(target)].find((node) => node.getClientRects().length) ||
    app.querySelector(".welcome-tools button");
  el?.focus({ preventScroll: true });
}

export function filterProjects(app, query) {
  const rows = [...app.querySelectorAll(".project-row")];
  const needle = query.trim().toLowerCase();
  for (const row of rows) row.hidden = !row.textContent.toLowerCase().includes(needle);
  const empty = app.querySelector(".no-projects");
  if (empty) empty.hidden = rows.some((row) => !row.hidden);
}

export function bindWelcome(app, ui, launch) {
  app.addEventListener("submit", (event) => {
    if (event.target.id !== "blank-project") return;
    event.preventDefault();
    const input = event.target.elements.name;
    launch(input.value.trim() || input.placeholder, event.target.dataset.kind, event.target.elements.sceneRenderer.value);
  });
  app.addEventListener("keydown", (event) => {
    if (event.target.id !== "saved-search") return;
    if (event.key === "Escape" && event.target.value) {
      event.preventDefault();
      event.stopPropagation();
      event.target.value = ui.savedQuery = "";
      filterProjects(app, "");
    } else if (event.key === "Enter") {
      event.preventDefault();
      app.querySelector(".project-row:not([hidden]) .recent-project")?.click();
    }
  });
  app.addEventListener("input", (event) => {
    if (event.target.id !== "saved-search") return;
    ui.savedQuery = event.target.value;
    filterProjects(app, ui.savedQuery);
  });
}
