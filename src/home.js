import { count, btn } from "./elements.js";
import { projectKinds, kindOfProject, projectTemplates, templateType } from "./projects.js";
import { esc as e, icon } from "./visuals.js";

function option(action, id, sym, title, detail, style = "") {
  return `<button type="button" data-action="${action}" data-id="${e(id)}" class="starter-option ${style}">
    <i class="starter-symbol">${icon(sym)}</i><span><strong>${e(title)}</strong><small>${e(detail)}</small></span>${icon("right")}</button>`;
}

function recentProjects(data, active) {
  const projects = data.preview ? [] : [active, ...data.societies.filter((p) => p.id !== active.id).reverse()];
  return `<section class="starter-recents"><header><h3>Open a project</h3>${btn("import", "Import file", "open", "import-link")}</header>
    <div class="recent-list">${
      projects
        .map((p) => {
          const kind = projectKinds[kindOfProject(p)];
          return option(
            "open-society",
            p.id,
            kind.icon,
            p.name,
            kind.name + " · " + count(p.people.length, "agent"),
            "recent-project",
          );
        })
        .join("") || '<p class="no-projects">Projects you save in this browser appear here.</p>'
    }</div></section>`;
}

function blankForm() {
  return `<form id="blank-project"><fieldset><legend>Project type</legend><div class="kind-options">
    ${Object.entries(projectKinds)
      .map(
        ([id, k]) =>
          `<label><input type="radio" name="kind" value="${id}" ${id === "society" ? "checked" : ""}><span>${icon(k.icon)}${k.name}</span></label>`,
      )
      .join("")}
    </div></fieldset><label class="project-name">Project name<input name="name" autocomplete="off" placeholder="Untitled society" maxlength="120"></label>
    <button type="submit" class="button coral-action">${icon("plus")}Create project</button></form>`;
}

function starters(data, type) {
  const items = projectTemplates(data).filter((p) => templateType(p) === type);
  return `<div class="starter-tabs" role="group" aria-label="Preset type">${Object.entries(projectKinds)
    .map(
      ([id, k]) =>
        `<button data-action="starter-type" data-id="${id}" aria-pressed="${id === type}">${e(k.name)}</button>`,
    )
    .join("")}</div>
    <div class="starter-presets">${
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
          );
        })
        .join("") || "<p>No presets for this type yet.</p>"
    }</div>`;
}

export function welcome(data, s, u) {
  const blank = u.start === "blank",
    presets = u.start === "presets";
  return `<aside class="welcome-dock" aria-label="Project starter">
    <div class="welcome-inner">${blank || presets ? btn("starter", "Back", "left", "starter-back", "welcome") : ""}
    <h1>${blank ? "Start from scratch" : presets ? "Choose a preset" : "Welcome to Noopolis"}</h1>
    ${
      blank
        ? blankForm()
        : presets
          ? starters(data, u.starterType)
          : `<div class="start-choices">${option("starter", "blank", "plus", "Start from scratch", "Create a society, organization or team.", "start-blank")}
      ${option("starter", "presets", "library", "Use a preset", "Open an editable copy of a built-in or saved project.", "start-preset")}</div>${recentProjects(data, s)}`
    }
    </div></aside>`;
}

export function bindWelcome(app, launch) {
  app.addEventListener("change", (event) => {
    if (event.target.matches("#blank-project [name=kind]"))
      event.target.form.elements.name.placeholder = "Untitled " + event.target.value;
  });
  app.addEventListener("submit", (event) => {
    if (event.target.id !== "blank-project") return;
    event.preventDefault();
    const input = event.target.elements.name;
    launch(input.value.trim() || input.placeholder, event.target.elements.kind.value);
  });
}
