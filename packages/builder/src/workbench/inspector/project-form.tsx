// The project's settings: its name and description, its world (a preset, or layout, skin and behavior on their own,
// and its area of a real city), its city landscape and the instructions every member reads. Groups are set up and
// edited in the sidebar; only the project chooses a world here.
import * as React from "react";
import { chosenSkin, defaultSkin, ownLayout, promptPreview, resolvedLayout, resolvedSkin, skinLayout, type Society, type Team } from "@noopolis/model";
import { Field, SelectField, type Choices } from "@noopolis/ui/react";
import { PromptField, modal, promptValue, requiredName, textValue } from "../shared/index.ts";
import type { WorldEdit } from "./world-edit.ts";
import { WorldFields } from "./world-fields.tsx";

// The layout and skin a node shows when it names none: its parent's, or the project type's default.
export function inheritedWorld(s: Society, parent: Society | Team | null): { layout: string; skin: string } {
  if (!parent) {
    const skin = defaultSkin(s);
    return { layout: skinLayout(skin), skin };
  }
  return { layout: resolvedLayout(s, parent), skin: resolvedSkin(s, parent) };
}

export interface ProjectEdit {
  name: string;
  description: string;
  // The instructions every member reads; undefined keeps them written from the project.
  prompt: string | undefined;
  // The city landscape of a society without a group of its own; undefined leaves it.
  landscape: string | undefined;
  world: WorldEdit;
}

/** Opens the project settings; `onSave` applies them. */
export function projectForm(s: Society, onSave: (edit: ProjectEdit) => void): void {
  const root = s.teams.find((team) => team.id === s.rootGroupId);
  const node = root ?? s, generated = promptPreview(s, node.id), prompt = root ? root.prompt : s.prompt;
  const landscapes: Choices = [["canal", "Canal and bridges"], ["park", "Park and promenade"]];
  modal(
    "Project settings",
    <>
      <Field title="Name" name="name" value={node.name} required />
      <Field title="Description" name="description" value={node.description} area />
      <WorldFields blueprint={s.blueprint} layout={ownLayout(s, node)} skin={chosenSkin(s, node)} behavior={s.behavior}
        inherited={inheritedWorld(s, null)} nested={false} mapArea={s.mapArea} />
      {!root && <SelectField title="City landscape" name="cityLandscape" choices={landscapes} value={s.cityLandscape || "canal"} />}
      <PromptField file="TEAM.md" name="prompt" value={prompt} generated={generated} />
    </>,
    "Save changes",
    (f) => onSave({
      name: requiredName(f), description: textValue(f, "description"), prompt: promptValue(f, "prompt", prompt, generated),
      landscape: f.has("cityLandscape") ? textValue(f, "cityLandscape") : undefined,
      world: {
        blueprint: textValue(f, "blueprint"), layout: textValue(f, "worldLayout"), skin: textValue(f, "sceneRenderer"), behavior: textValue(f, "behavior"),
        ...(f.has("mapArea") && { mapArea: textValue(f, "mapArea") }),
      },
    }),
  );
}
