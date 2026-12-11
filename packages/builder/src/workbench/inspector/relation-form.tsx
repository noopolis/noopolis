// The relationship form.
import * as React from "react";
import { RELATIONS, entities, uid, type GraphNode, type Relation, type Society } from "@noopolis/model";
import { Field, SelectField } from "@noopolis/ui/react";
import { modal, textValue } from "../shared/index.ts";

const option = (n: { id: string; name: string }): [string, string] => [n.id, n.name];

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
