// The Projects page canvas: the welcome choices, the blank project form and the preset chooser.
import * as React from "react";
import { blueprintRegistry, type Society } from "@noopolis/model";
import {
  isProjectKind, libraryKind, presetCoverId, presetStats, projectFromTemplate, projectKinds, projectTemplates, sharedItems, skinExample,
  type LibraryWorkspace, type ProjectKind,
} from "../../simulation/catalog/index.ts";
import { count } from "../../ui/index.ts";
import { Action, Icon } from "../../ui/components.ts";
import { blueprints, skins } from "../../worlds/contract/index.ts";
import { PresetCard, SkinPreview, SocietyPreview, WorldCover, type ViewState } from "../shared/index.ts";
import { OpenFolder } from "./OpenFolder.tsx";

// Creates a blank project: its name, kind and world (a world preset, which sets layout and skin, or a skin alone).
export type CreateProject = (name: string, type: string, world: string) => void;

const starts = [
  ["society", "New society", "Build a city of households and organizations."],
  ["organization", "New organization", "Design teams, agents and how they work together."],
  ["presets", "Use a preset", "Start with a newsroom, a summit or a whole neighborhood."],
] as const;

const ecosystem = {
  Spawnfile: "https://spawnfile.com/",
  Simfile: "https://simfile.org/",
  Moltnet: "https://moltnet.dev/",
  "GitHub organization": "https://github.com/noopolis",
};

function EcosystemFooter(): React.JSX.Element {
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

function StartChoices(): React.JSX.Element {
  return (
    <>
      <header className="canvas-greeting">
        <h1>Welcome to Noopolis</h1>
        <p>
          Design teams and cities of AI agents visually, preview how they interact, and export ready-to-run{" "}
          <a
            href={ecosystem.Spawnfile}
            target="_blank"
            rel="noopener noreferrer"
            title="Open Spawnfile in a new tab"
          >
            Spawnfile
          </a>{" "}
          (agents &amp; teams) and{" "}
          <a
            href={ecosystem.Simfile}
            target="_blank"
            rel="noopener noreferrer"
            title="Open Simfile in a new tab"
          >
            Simfile
          </a>{" "}
          (shared world) projects.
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
        <Action action="start-template" id="society-amsterdam" label="Explore Amsterdam" icon="map" className="welcome-action" />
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

const hints: Record<ProjectKind, string> = {
  society: "Bring organizations together in a shared world.",
  organization: "Build an organization you can reuse in other societies.",
  team: "Build a team you can add to an organization or society.",
};

const fieldValue = (form: HTMLFormElement, name: string): string => {
  const field = form.elements.namedItem(name);
  return field instanceof HTMLInputElement || field instanceof HTMLSelectElement ? field.value : "";
};

function BlankForm({ kind, onCreate }: { kind: ProjectKind; onCreate: CreateProject }): React.JSX.Element {
  const [world, setWorld] = React.useState("");
  const preset = blueprintRegistry.get(world);
  function submit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = event.currentTarget;
    const name = form.elements.namedItem("name");
    const placeholder = name instanceof HTMLInputElement ? name.placeholder : "";
    onCreate(fieldValue(form, "name").trim() || placeholder, kind, fieldValue(form, "world"));
  }
  return (
    <form id="blank-project" data-kind={kind} onSubmit={submit}>
      <p className="form-hint">{hints[kind]}</p>
      <label className="project-name">
        {projectKinds[kind].name} name
        <input name="name" autoComplete="off" placeholder={"Untitled " + kind} maxLength={120} />
      </label>
      <label className="field">
        <span>World</span>
        <select name="world" value={world} onChange={e => setWorld(e.target.value)}>
          <option value="">{kind === "society" ? "Default for this society" : "Automatic (match the project)"}</option>
          <optgroup label="Worlds">
            {blueprints.all.map((each) => <option key={"preset:" + each.id} value={each.id}>{each.name}</option>)}
          </optgroup>
          <optgroup label="Other views">
            {skins.all.filter((each) => !blueprintRegistry.get(each.id)).map((each) => <option key={each.id} value={each.id}>{each.name}</option>)}
          </optgroup>
        </select>
      </label>
      <SkinPreview id={preset?.skin ?? world} layout={preset?.layout} findExample={skinExample} caption />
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
          className="button outline"
        />
      </div>
    </form>
  );
}

function StarterPresets({ data, type }: { data: LibraryWorkspace; type: ProjectKind }): React.JSX.Element {
  const items = React.useMemo(
    () => projectTemplates(data).filter((p) => !p.id.startsWith("project:") && libraryKind(p) === type),
    [data, type],
  );
  const previews = React.useMemo(
    () => new Map(items.map((p) => [p.id, p.societyPreset ?? projectFromTemplate(p)])),
    [items],
  );
  const shared = (data.libraries || []).flatMap(sharedItems).filter((p) => p.kind === type || (p.kind === "family" && type === "team"));
  const designOf = (p: (typeof shared)[number]): Society | null => {
    const definition = p.definition || p.cached;
    return definition && "society" in definition ? definition.society : null;
  };
  return (
    <>
      <div className="starter-tabs" role="group" aria-label="Preset type">
        {Object.entries(projectKinds).map(([id, kind]) => (
          <Action key={id} action="starter-type" id={id} label={kind.name} aria-pressed={id === type} />
        ))}
      </div>
      <div className={"starter-presets preset-grid" + (type === "society" ? " society-presets" : "")}>
        {items.map((p) => {
          const root = p.teams.find((t) => t.id === p.root);
          const preview = previews.get(p.id);
          const skin = preview ? skins.resolve(preview) : null;
          const coverId = presetCoverId(p);
          const stats = preview ? presetStats(preview, type) : null;
          const cover = coverId || (preview && skin)
            ? <WorldCover project={preview} kind={skin?.id || "building"} coverId={coverId} label="" />
            : preview
              ? <span className="diagram-slot"><SocietyPreview society={preview} /></span>
              : <i className="starter-symbol"><Icon name={projectKinds[type].icon} /></i>;
          return (
            <PresetCard
              key={p.id}
              as="button"
              dataAction="start-template"
              dataId={p.id}
              className={root?.color}
              cover={cover}
              title={p.name}
              headerEnd={<Icon name="right" />}
              description={root?.description || count(p.people.length, "agent")}
              meta={stats?.text || count(p.people.length, "agent")}
            />
          );
        })}
        {shared.map((p) => {
          const design = designOf(p);
          const skin = design ? skins.resolve(design) : null;
          const stats = design ? presetStats(design, type) : null;
          const cover = design && skin
            ? <WorldCover project={design} kind={skin.id} label="" />
            : design
              ? <span className="diagram-slot"><SocietyPreview society={design} /></span>
              : <i className="starter-symbol"><Icon name={projectKinds[type].icon} /></i>;
          return (
            <PresetCard
              key={p.id}
              as="button"
              dataAction="start-template"
              dataId={p.id}
              cover={cover}
              title={p.name}
              headerEnd={<Icon name="right" />}
              description={p.sourceName ?? ""}
              meta={stats?.text}
            />
          );
        })}
        {!items.length && !shared.length && <p>No presets for this type yet.</p>}
      </div>
    </>
  );
}

export function Welcome({ data, ui, onCreate }: { data: LibraryWorkspace; ui: ViewState; onCreate: CreateProject }): React.JSX.Element {
  const type = isProjectKind(ui.start) ? ui.start : null;
  const openingFolder = ui.start === "folder";
  const choosing = type || ui.start === "presets" || openingFolder;
  const starterType = isProjectKind(ui.starterType) ? ui.starterType : "society";
  const starterTitle = type ? "New " + type : openingFolder ? "Open a folder" : "Choose a preset";
  return (
    <section className="viewport welcome-canvas" aria-label="Welcome canvas">
      <div id="starter-content" className={"welcome-center" + (choosing ? " choosing" : "")}>
        {choosing ? (
          <section
            className={"starter-card" + (type || openingFolder ? "" : " preset-chooser")}
            aria-labelledby="starter-title"
          >
            <header>
              <h1 id="starter-title" tabIndex={-1}>
                {starterTitle}
              </h1>
              <Action action="starter" id="welcome" label="Close chooser" icon="x" only />
            </header>
            {type ? (
              <BlankForm key={type} kind={type} onCreate={onCreate} />
            ) : openingFolder ? (
              <OpenFolder ui={ui} />
            ) : (
              <StarterPresets data={data} type={starterType} />
            )}
          </section>
        ) : (
          <StartChoices />
        )}
      </div>
    </section>
  );
}
