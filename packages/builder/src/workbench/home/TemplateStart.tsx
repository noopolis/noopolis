// A new team's or organization's start: empty, or a copy of a ready-made one, picked from pictures.
import * as React from "react";
import {
  libraryKind, organizationStart, presetCoverId, projectFromTemplate, projectTemplates, type LibraryWorkspace, type ProjectKind,
} from "../../simulation/catalog/index.ts";
import { CoverPicker, type CoverPickerItem } from "@noopolis/ui/react";
import { skins } from "../../worlds/contract/index.ts";
import { WorldCover } from "../shared/index.ts";
import { KindArt } from "./home-parts.tsx";
import type { CreateProject } from "./NewSimulation.tsx";
import type { SetupStart } from "./setup-start.ts";
import { peopleWord } from "./start-choices.ts";

export function useTemplateStart(data: LibraryWorkspace, kind: Exclude<ProjectKind, "society">, onCreate: CreateProject): SetupStart {
  const name = kind === "team" ? "team" : "organization";
  const templates = React.useMemo(() => projectTemplates(data)
    .filter((p) => !p.id.startsWith("project:") && libraryKind(p) === kind)
    .map((p) => {
      const design = p.societyPreset ?? projectFromTemplate(p);
      const cover = <WorldCover project={design} kind={skins.resolve(design).id || "building"} coverId={presetCoverId(p)} label="" />;
      return { template: p, design, cover };
    }), [data, kind]);
  const [choice, setChoice] = React.useState(() => templates[0]?.template.id ?? "");
  const chosen = templates.find((each) => each.template.id === choice);
  const groups = React.useMemo((): { id: string; label: string; options: CoverPickerItem<string>[] }[] => [
    { id: "blank", label: "Start empty", options: [{ id: "", label: "Empty " + name, detail: "Add people as you go", keywords: "new blank", cover: <KindArt kind={kind} /> }] },
    { id: "samples", label: "Ready-made " + name + "s", options: templates.map(({ template, design, cover }) => ({
      id: template.id, label: template.name, detail: peopleWord(design.people.length), keywords: design.description ?? "", cover,
    })) },
  ], [templates, kind, name]);
  return {
    world: chosen?.template.name ?? "Empty " + name,
    people: chosen ? chosen.design.people.length : 0,
    design: chosen?.design,
    sample: !!chosen,
    cover: chosen?.cover ?? <KindArt kind={kind} />,
    defaultName: chosen?.template.name ?? "Untitled " + name,
    create: (title) => {
      if (chosen) onCreate(title, kind, "", chosen.template.id);
      else onCreate(title, kind, kind === "organization" ? organizationStart : "");
    },
    picker: <CoverPicker label={"How the " + name + " starts"} name="start" value={choice} groups={groups} onChange={setChoice}
      searchLabel={"Search ready-made " + name + "s"} emptyText={"No " + name + " matches. Try another name."} />,
  };
}
