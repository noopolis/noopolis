// The Projects page chooser: the blank project form, the preset chooser and the open-a-folder panel. It loads with
// the workbench chunk, so the welcome choices draw without the catalog's presets and previews.
import * as React from "react";
import { blueprintRegistry, type Society } from "@noopolis/model";
import {
  isProjectKind, libraryKind, presetCoverId, presetStats, projectFromTemplate, projectKinds, placeExample, projectTemplates, sharedItems,
  type LibraryWorkspace, type ProjectKind,
} from "../../simulation/catalog/index.ts";
import { count } from "@noopolis/ui";
import { Action, Icon, PresetCard } from "@noopolis/ui/react";
import { blueprints, skins } from "../../worlds/contract/index.ts";
import { SkinPreview, SocietyPreview, WorldCover, type ViewState } from "../shared/index.ts";
import { OpenFolder } from "./OpenFolder.tsx";

// Creates a blank project: its name, kind and world (a world preset, which sets layout and skin, or a skin alone).
export type CreateProject = (name: string, type: string, world: string) => void;

const hints: Record<ProjectKind, string> = {
  society: "Bring organizations together in a shared world.",
  organization: "Build an organization you can reuse in other societies.",
  team: "Build a team you can add to an organization or society.",
};

// The world presets that are not a real city's map.
const madeUp = new Set(["city", "metropolis"]);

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
      {kind === "society" && <>
        <label className="field">
          <span>Where it happens</span>
          <select name="world" value={world} onChange={e => setWorld(e.target.value)}>
            <option value="">An empty town you fill lot by lot</option>
            <optgroup label="A real city">
              {blueprints.all.filter((each) => !madeUp.has(each.id)).map((each) => <option key={"preset:" + each.id} value={each.id}>{each.name}</option>)}
            </optgroup>
            <optgroup label="Made-up places">
              {blueprints.all.filter((each) => madeUp.has(each.id) && each.id !== "city").map((each) => <option key={"preset:" + each.id} value={each.id}>{each.name}</option>)}
              {skins.all.filter((each) => !blueprintRegistry.get(each.id)).map((each) => <option key={each.id} value={each.id}>{each.name}</option>)}
            </optgroup>
          </select>
        </label>
        <SkinPreview id={preset?.skin ?? world} layout={preset?.layout} findExample={placeExample} caption />
      </>}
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

export interface StartProjectProps { data: LibraryWorkspace; ui: ViewState; onCreate: CreateProject }

export function StartProject({ data, ui, onCreate }: StartProjectProps): React.JSX.Element {
  const type = isProjectKind(ui.start) ? ui.start : null;
  const openingFolder = ui.start === "folder";
  const starterType = isProjectKind(ui.starterType) ? ui.starterType : "society";
  const starterTitle = type ? "New " + type : openingFolder ? "Open a folder" : "Choose a preset";
  return (
    <section className={"starter-card" + (type || openingFolder ? "" : " preset-chooser")} aria-labelledby="starter-title">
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
  );
}
