// The society, group and relationship forms.
import * as React from "react";
import { RELATIONS, chosenSkin, entities, ownLayout, promptPreview, uid, type GraphNode, type Relation, type Society } from "@noopolis/model";
import { Field, SelectField, type Choices } from "@noopolis/ui/react";
import { PromptField, modal, promptValue, requiredName, textValue } from "../shared/index.ts";
import type { WorldEdit } from "./world-edit.ts";
export type { TeamEdit } from "./world-edit.ts";
import { WorldFields } from "./world-fields.tsx";
import { inheritedWorld, worldOf } from "./group-form.tsx";
export { teamForm } from "./group-form.tsx";

const option = (n: { id: string; name: string }): [string, string] => [n.id, n.name];

export function societyForm(
  s: Society,
  onSave: (name: string, description: string, prompt: string | undefined, landscape: string, world: WorldEdit | undefined) => void,
): void {
  const generated = promptPreview(s, s.id);
  const landscapes: Choices = [["canal", "Canal and bridges"], ["park", "Park and promenade"]];
  modal(
    "Edit society",
    <>
      <Field title="Society name" name="name" value={s.name} required />
      <Field title="Description" name="description" value={s.description} area />
      <WorldFields blueprint={s.blueprint} layout={ownLayout(s, s)} skin={chosenSkin(s)} behavior={s.behavior}
        inherited={inheritedWorld(s, null)} nested={false} mapArea={s.mapArea} />
      <SelectField title="City landscape" name="cityLandscape" choices={landscapes} value={s.cityLandscape || "canal"} />
      <PromptField file="TEAM.md" name="prompt" value={s.prompt} generated={generated} />
    </>,
    "Save changes",
    (f) => onSave(requiredName(f), textValue(f, "description"), promptValue(f, "prompt", s.prompt, generated),
      textValue(f, "cityLandscape"), worldOf(f, true, false)),
  );
}

export function relationForm(
  s: Society,
  r: Relation | null,
  from: string | null | undefined,
  onSave: (relation: Relation) => void,
  remove: () => void,
  target: string | undefined,
): void {
  const nodes: GraphNode[] = entities(s).filter((n) => n.id !== s.id);
  const first = nodes[0];
  if (nodes.length < 2 || !first) throw new Error("Add two agents or teams to create a relationship.");
  const origin = r?.from || nodes.find((n) => n.id === from)?.id || first.id;
  const to = r?.to || nodes.find((n) => n.id === target && n.id !== origin)?.id || nodes.find((n) => n.id !== origin)?.id;
  modal(
    r ? "Edit relationship" : "New relationship",
    <>
      <SelectField title="From" name="from" choices={nodes.map(option)} value={origin} />
      <label className="field">
        <span>Relationship</span>
        <input aria-label="Relationship" name="type" list="relation-types" defaultValue={r?.type || "Consults"} required />
        <datalist id="relation-types">{RELATIONS.map((v) => <option key={v}>{v}</option>)}</datalist>
      </label>
      <SelectField title="To" name="to" choices={nodes.map(option)} value={to} />
      <Field title="Context" name="note" value={r?.note} area />
    </>,
    r ? "Save relationship" : "Create relationship",
    (f) => {
      const from = textValue(f, "from"), to = textValue(f, "to"), type = textValue(f, "type");
      if (from === to || !type) throw new Error("Choose two different people or teams and name the relationship.");
      onSave({ id: r?.id || uid("tie"), from, to, type, note: textValue(f, "note") });
    },
    r ? remove : null,
  );
}
