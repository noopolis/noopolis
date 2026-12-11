// The Projects page chooser: the blank project form, the preset chooser and the open-a-folder panel. It loads with
// the workbench chunk, so the welcome choices draw without the catalog's presets and previews.
import * as React from "react";
import type { Society } from "@noopolis/model";
import {
  isProjectKind, libraryKind, organizationStart, pickedPresets, presetCoverId, presetStats, projectFromTemplate, projectKinds, projectTemplates,
  sharedItems, type LibraryWorkspace, type ProjectKind, type Template,
} from "../../simulation/catalog/index.ts";
import { count } from "@noopolis/ui";
import { Action, Icon, PresetCard } from "@noopolis/ui/react";
import { skins } from "../../worlds/contract/index.ts";
import { SocietyPreview, WorldCover, type ViewState } from "../shared/index.ts";
import { NewSimulation, type CreateProject } from "./NewSimulation.tsx";

export type { CreateProject };
import { OpenFolder } from "./OpenFolder.tsx";

// Creates a project: its name, kind and world (a world preset, which sets layout and skin, or a skin alone), or a
// copy of a ready-made preset under that name.

const hints: Record<ProjectKind, string> = {
  society: "Bring organizations together in a shared world.",
  organization: "Build an organization you can reuse in other societies.",
  team: "Build a team you can add to an organization or society.",
};

const fieldValue = (form: HTMLFormElement, name: string): string => {
  const field = form.elements.namedItem(name);
  return field instanceof HTMLInputElement ? field.value : "";
};

function BlankForm({ kind, onCreate }: { kind: ProjectKind; onCreate: CreateProject }): React.JSX.Element {
  function submit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const form = event.currentTarget;
    const name = form.elements.namedItem("name");
    const placeholder = name instanceof HTMLInputElement ? name.placeholder : "";
    onCreate(fieldValue(form, "name").trim() || placeholder, kind, kind === "organization" ? organizationStart : "");
  }
  return (
    <form id="blank-project" data-kind={kind} onSubmit={submit}>
      <p className="form-hint">{hints[kind]}</p>
      <label className="project-name">
        {projectKinds[kind].name} name
        <input name="name" autoComplete="off" placeholder={"Untitled " + kind} maxLength={120} />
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
          className="button outline"
        />
      </div>
    </form>
  );
}

// The chooser's tabs: Our picks first, then one per project kind.
type StarterTab = ProjectKind | "picks";
const starterTabs: [id: StarterTab, label: string][] = [
  ["picks", "Our picks"],
  ...(["society", "organization", "team"] as const).map((id): [StarterTab, string] => [id, projectKinds[id].name]),
];
const isStarterTab = (id: string | null | undefined): id is StarterTab => id === "picks" || isProjectKind(id);

// One built-in preset as a card: its cover, name, a line about it and its numbers.
function TemplateCard({ template: p, line }: { template: Template; line?: string | undefined }): React.JSX.Element {
  const type = libraryKind(p);
  const kind = isProjectKind(type) ? type : "society";
  const root = p.teams.find((t) => t.id === p.root);
  const preview = React.useMemo(() => p.societyPreset ?? projectFromTemplate(p), [p]);
  const skin = skins.resolve(preview);
  const coverId = presetCoverId(p);
  const stats = presetStats(preview, kind);
  return (
    <PresetCard
      as="button"
      dataAction="start-template"
      dataId={p.id}
      className={root?.color}
      cover={<WorldCover project={preview} kind={skin.id || "building"} coverId={coverId} label="" />}
      title={p.name}
      headerEnd={<Icon name="right" />}
      description={line || root?.description || count(p.people.length, "agent")}
      meta={stats.text || count(p.people.length, "agent")}
    />
  );
}

function StarterPresets({ data, type }: { data: LibraryWorkspace; type: StarterTab }): React.JSX.Element {
  const picks = React.useMemo(() => (type === "picks" ? pickedPresets() : []), [type]);
  const items = React.useMemo(
    () => (type === "picks" ? [] : projectTemplates(data).filter((p) => !p.id.startsWith("project:") && libraryKind(p) === type)),
    [data, type],
  );
  const shared = type === "picks"
    ? []
    : (data.libraries || []).flatMap(sharedItems).filter((p) => p.kind === type || (p.kind === "family" && type === "team"));
  const designOf = (p: (typeof shared)[number]): Society | null => {
    const definition = p.definition || p.cached;
    return definition && "society" in definition ? definition.society : null;
  };
  return (
    <>
      <div className="starter-tabs" role="group" aria-label="Preset type">
        {starterTabs.map(([id, label]) => (
          <Action key={id} action="starter-type" id={id} label={label} aria-pressed={id === type} />
        ))}
      </div>
      <div className={"starter-presets preset-grid" + (type === "society" || type === "picks" ? " society-presets" : "")}>
        {picks.map(({ template, line }) => <TemplateCard key={template.id} template={template} line={line} />)}
        {items.map((p) => <TemplateCard key={p.id} template={p} />)}
        {shared.map((p) => {
          const design = designOf(p);
          const skin = design ? skins.resolve(design) : null;
          const stats = design && type !== "picks" ? presetStats(design, type) : null;
          const cover = design && skin
            ? <WorldCover project={design} kind={skin.id} label="" />
            : design
              ? <span className="diagram-slot"><SocietyPreview society={design} /></span>
              : <i className="starter-symbol"><Icon name={projectKinds[type === "picks" ? "society" : type].icon} /></i>;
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
        {!picks.length && !items.length && !shared.length && <p>No presets for this type yet.</p>}
      </div>
    </>
  );
}

export interface StartProjectProps { data: LibraryWorkspace; ui: ViewState; onCreate: CreateProject }

export function StartProject({ data, ui, onCreate }: StartProjectProps): React.JSX.Element {
  const type = isProjectKind(ui.start) ? ui.start : null;
  const openingFolder = ui.start === "folder";
  const starterType = isStarterTab(ui.starterType) ? ui.starterType : "picks";
  const starterTitle = type === "society" ? "New simulation" : type ? "New " + type : openingFolder ? "Open a folder" : "Choose a preset";
  return (
    <section className={"starter-card" + (type === "society" ? " simulation-chooser" : type || openingFolder ? "" : " preset-chooser")} aria-labelledby="starter-title">
      <header>
        <h1 id="starter-title" tabIndex={-1}>
          {starterTitle}
        </h1>
        <Action action="starter" id="welcome" label="Close chooser" icon="x" only />
      </header>
      {type === "society" ? (
        <NewSimulation data={data} onCreate={onCreate} />
      ) : type ? (
        <BlankForm key={type} kind={type} onCreate={onCreate} />
      ) : openingFolder ? (
        <OpenFolder ui={ui} />
      ) : (
        <StarterPresets data={data} type={starterType} />
      )}
    </section>
  );
}
