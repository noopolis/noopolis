import * as React from "react";
import { sharedItems } from "../library-items.js";
import { count } from "../elements.js";
import { folderDismissed } from "../io.js";
import { projectKinds, kindOfProject, projectTemplates, templateType } from "../projects.js";
import { skinChoices } from "../scene-kind.js";
import { societyPreview } from "../society-preview.js";
import { Action, Icon } from "./Controls.jsx";
import { WorkspaceNav } from "./Navigation.jsx";

function Option({ action, id, icon, title, detail, className = "", society }) {
  return (
    <button type="button" data-action={action} data-id={id} className={"starter-option " + className}>
      {society ? (
        <span className="diagram-slot" dangerouslySetInnerHTML={{ __html: societyPreview(society) }} />
      ) : (
        <i className="starter-symbol">
          <Icon name={icon} />
        </i>
      )}
      <span>
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      <Icon name="right" />
    </button>
  );
}

function ProjectsSidebar({ data, ui }) {
  const browsing = ui.start === "saved";
  const [query, setQuery] = React.useState("");
  const search = query.trim().toLowerCase();
  const projects = [...data.societies]
    .reverse()
    .sort((a, b) => Number(b.id === data.active) - Number(a.id === data.active));
  const matches = (p) =>
    [p.name, projectKinds[kindOfProject(p)].name, count(p.people.length, "agent")]
      .join(" ")
      .toLowerCase()
      .includes(search);
  function searchKeys(event) {
    if (event.key === "Escape" && query) {
      event.preventDefault();
      event.stopPropagation();
      setQuery("");
    } else if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget
        .closest(".saved-projects")
        .querySelector(".project-row:not([hidden]) .recent-project")
        ?.click();
    }
  }
  return (
    <aside
      id="project-sidebar"
      className={"welcome-dock" + (browsing ? " is-browsing" : "")}
      aria-label="Workspace sidebar"
    >
      <WorkspaceNav page="home" />
      <section className="saved-projects" id="saved-projects" aria-labelledby="projects-title">
        <header className="projects-head">
          <h2 id="projects-title">Your projects</h2>
          {browsing && <Action action="starter" id="welcome" label="Close saved projects" icon="x" only />}
        </header>
        {(projects.length > 0 || browsing) && (
          <label className="project-search">
            <Icon name="search" />
            <input
              id="saved-search"
              type="search"
              aria-label="Search saved projects"
              aria-controls="saved-project-list"
              placeholder="Search projects"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={searchKeys}
              autoComplete="off"
            />
          </label>
        )}
        <div className="recent-list" id="saved-project-list">
          {projects.map((project) => {
            const kind = projectKinds[kindOfProject(project)];
            return (
              <div className="project-row" key={project.id} hidden={!matches(project)}>
                <Option
                  action="open-society"
                  id={project.id}
                  icon={kind.icon}
                  title={project.name}
                  detail={kind.name + " · " + count(project.people.length, "agent")}
                  className="recent-project"
                />
                <Action
                  action="delete-project"
                  label={"Delete " + project.name}
                  icon="trash"
                  className="project-trash"
                  id={project.id}
                  only
                />
              </div>
            );
          })}
          <p className="no-projects" hidden={projects.some(matches)}>
            {projects.length ? "No matching projects." : "No saved projects yet."}
          </p>
        </div>
        <footer className="sidebar-actions">
          {folderDismissed(ui.folder, data) && (
            <Action
              action="reopen-folder"
              label="Reopen folder project"
              icon="open"
              className="sidebar-action"
            />
          )}
          <Action action="starter" id="team" label="New team" icon="people" className="sidebar-action" />
          <Action action="import" label="Import project" icon="open" className="sidebar-action" />
        </footer>
      </section>
    </aside>
  );
}

const starts = [
  ["society", "New society", "Build a city of households and organizations."],
  ["organization", "New organization", "Design teams, agents and how they work together."],
  ["presets", "Use a preset", "Start with a newsroom, a summit or a whole neighborhood."],
];

function StartChoices() {
  return (
    <>
      <header className="canvas-greeting">
        <h1>Welcome to Noopolis</h1>
        <p>
          A visual builder for societies of AI agents. Shape the agents and teams in{" "}
          <a
            href="https://spawnfile.com/"
            target="_blank"
            rel="noopener noreferrer"
            title="Open Spawnfile in a new tab"
          >
            Spawnfile
          </a>
          , and the world they share in{" "}
          <a
            href="https://simfile.org/"
            target="_blank"
            rel="noopener noreferrer"
            title="Open Simfile in a new tab"
          >
            Simfile
          </a>
          .
        </p>
      </header>
      <div className="welcome-tools" role="group" aria-label="Start a project">
        {starts.map(([id, label, detail]) => (
          <button
            type="button"
            key={id}
            className={"welcome-action start-card " + id}
            aria-label={label}
            data-action="starter"
            data-id={id}
            aria-controls="starter-content"
          >
            <span className="start-art" aria-hidden="true" />
            <span className="start-copy">
              <strong>
                {label}
                <Icon name="right" />
              </strong>
              <small>{detail}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="welcome-secondary">
        <Action
          action="starter"
          id="saved"
          label="Open saved"
          icon="open"
          className="welcome-action"
          aria-controls="saved-projects"
        />
      </div>
    </>
  );
}

function BlankForm({ kind, onCreate }) {
  function submit(event) {
    event.preventDefault();
    const { name, sceneRenderer } = event.currentTarget.elements;
    onCreate(name.value.trim() || name.placeholder, kind, sceneRenderer.value);
  }
  const hints = {
    society: "Bring organizations together in a shared world.",
    organization: "Build an organization you can reuse in other societies.",
    team: "Build a team you can add to an organization or society.",
  };
  return (
    <form id="blank-project" data-kind={kind} onSubmit={submit}>
      <p className="form-hint">{hints[kind]}</p>
      <label className="project-name">
        {projectKinds[kind].name} name
        <input name="name" autoComplete="off" placeholder={"Untitled " + kind} maxLength={120} />
      </label>
      <label className="field">
        <span>Visual skin</span>
        <select name="sceneRenderer" defaultValue="">
          {skinChoices.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="create-actions">
        <button type="submit" className="button coral-action">
          <Icon name="plus" />
          Create {kind}
        </button>
        <Action
          action="starter"
          id="presets"
          label="Choose a preset"
          icon="library"
          className="button subtle"
        />
      </div>
    </form>
  );
}

function StarterPresets({ data, type }) {
  const items = projectTemplates(data).filter((p) => templateType(p) === type);
  const shared = (data.libraries || []).flatMap(sharedItems).filter((p) => p.kind === type || (p.kind === "family" && type === "team"));
  return (
    <>
      <div className="starter-tabs" role="group" aria-label="Preset type">
        {Object.entries(projectKinds).map(([id, kind]) => (
          <Action key={id} action="starter-type" id={id} label={kind.name} aria-pressed={id === type} />
        ))}
      </div>
      <div className={"starter-presets" + (type === "society" ? " society-presets" : "")}>
        {items.map((p) => {
          const root = p.teams.find((t) => t.id === p.root);
          return (
            <Option
              key={p.id}
              action="start-template"
              id={p.id}
              icon={projectKinds[type].icon}
              title={p.name}
              detail={root.description || count(p.people.length, "agent")}
              className={root.color}
              society={p.societyPreset}
            />
          );
        })}
        {shared.map((p) => <Option key={p.id} action="start-template" id={p.id} icon={projectKinds[type].icon}
          title={p.name} detail={p.sourceName} society={type === "society" ? (p.definition || p.cached)?.society : null} />)}
        {!items.length && !shared.length && <p>No presets for this type yet.</p>}
      </div>
    </>
  );
}

export function Welcome({ data, ui, onCreate }) {
  const type = Object.hasOwn(projectKinds, ui.start) ? ui.start : null;
  const choosing = type || ui.start === "presets";
  return (
    <>
      <ProjectsSidebar key={ui.start} data={data} ui={ui} />
      <section className="viewport welcome-canvas" aria-label="Welcome canvas">
        <div id="starter-content" className={"welcome-center" + (choosing ? " choosing" : "")}>
          {choosing ? (
            <section
              className={"starter-card" + (type ? "" : " preset-chooser")}
              aria-labelledby="starter-title"
            >
              <header>
                <h1 id="starter-title" tabIndex={-1}>
                  {type ? "New " + type : "Choose a preset"}
                </h1>
                <Action action="starter" id="welcome" label="Close chooser" icon="x" only />
              </header>
              {type ? (
                <BlankForm key={type} kind={type} onCreate={onCreate} />
              ) : (
                <StarterPresets data={data} type={ui.starterType} />
              )}
            </section>
          ) : (
            <StartChoices />
          )}
        </div>
      </section>
    </>
  );
}
