import { skins } from "../worlds/contract/index.ts";
import * as React from "react";
import { sharedItems, skinExample } from "../simulation/catalog/index.ts";
import { count } from "../ui/index.ts";
import { SocietyPreview } from "../workbench/shared/index.ts";
import { folderDismissed } from "../simulation/export/index.ts";
import { projectKinds, kindOfProject, projectTemplates, libraryKind } from "../simulation/catalog/index.ts";
import { architectureKits } from "@noopolis/model";
import { Action, Icon } from "../ui/components.ts";
import { SkinPreview, WorldCover } from "../workbench/shared/index.ts";

function Option({ action, id, icon, title, detail, className = "", society }) {
  const skin = society && skins.resolve(society);
  return (
    <button type="button" data-action={action} data-id={id} className={"starter-option " + className}>
      {skin?.architecture ? (
        <WorldCover project={society} kind={skin.id} label="" />
      ) : society ? (
        <span className="diagram-slot"><SocietyPreview society={society} /></span>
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

export function SavedProjects({ data, ui }) {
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
  );
}

const starts = [
  ["society", "New society", "Build a city of households and organizations."],
  ["organization", "New organization", "Design teams, agents and how they work together."],
  ["presets", "Use a preset", "Start with a newsroom, a summit or a whole neighborhood."],
];

const ecosystem = {
  Spawnfile: "https://spawnfile.com/",
  Simfile: "https://simfile.org/",
  Moltnet: "https://moltnet.dev/",
  "GitHub organization": "https://github.com/noopolis",
};

function EcosystemFooter() {
  return (
    <footer className="ecosystem-footer">
      <span id="ecosystem-heading">Our open-source ecosystem</span>
      <nav aria-labelledby="ecosystem-heading">
        {Object.entries(ecosystem).map(([name, url]) => (
          <a key={name} href={url} target="_blank" rel="noopener noreferrer">{name}</a>
        ))}
      </nav>
    </footer>
  );
}

function StartChoices() {
  return (
    <>
      <header className="canvas-greeting">
        <h1>Welcome to Noopolis</h1>
        <p>
          A visual builder for societies of AI agents. Shape the agents and teams in{" "}
          <a
            href={ecosystem.Spawnfile}
            target="_blank"
            rel="noopener noreferrer"
            title="Open Spawnfile in a new tab"
          >
            Spawnfile
          </a>
          , and the world they share in{" "}
          <a
            href={ecosystem.Simfile}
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
        <Action action="start-template" id="society-press-shift" label="Play the newsroom" icon="globe" className="welcome-action" />
        <Action
          action="starter"
          id="saved"
          label="Open saved"
          icon="open"
          className="welcome-action"
          aria-controls="saved-projects"
        />
      </div>
      <EcosystemFooter />
    </>
  );
}

function BlankForm({ kind, onCreate }) {
  const [skin, setSkin] = React.useState("");
  const [kit, setKit] = React.useState("");
  const hasArchitecture = skins.get(skin)?.architecture;
  function submit(event) {
    event.preventDefault();
    const { name, sceneRenderer } = event.currentTarget.elements;
    onCreate(name.value.trim() || name.placeholder, kind, sceneRenderer.value, hasArchitecture ? kit : "");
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
        <select name="sceneRenderer" value={skin} onChange={e => setSkin(e.target.value)}>
          {skins.choices.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {hasArchitecture && <label className="field">
        <span>City architecture</span>
        <select name="cityArchitecture" value={kit} onChange={e => setKit(e.target.value)}>
          <option value="">Skin default</option>
          {Object.entries(architectureKits).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>}
      <SkinPreview id={skin} findExample={skinExample} architecture={hasArchitecture ? kit : undefined} caption />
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
  const items = projectTemplates(data).filter((p) => libraryKind(p) === type);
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
  );
}
