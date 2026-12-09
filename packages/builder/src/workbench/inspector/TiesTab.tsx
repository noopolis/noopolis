// The Ties tab: one compact row per relationship with the other end's face, its kind, strength and context edited in
// place, and a docked row that adds a tie to another agent or group.
import * as React from "react";
import { RELATIONS, entities, entity, isPerson, tone, uid, type GraphNode, type Relation, type Society } from "@noopolis/model";
import { CanvasIcon, Icon } from "../../ui/components.ts";
import { Avatar, editProject, groupIcon, openTextEditor } from "../shared/index.ts";
import { Empty, Section, TabFrame } from "./kit.tsx";

function Face({ s, n }: { s: Society; n: GraphNode }): React.JSX.Element {
  if (isPerson(n)) return <Avatar society={s} agent={n} />;
  const team = s.teams.find((t) => t.id === n.id);
  return <i className={"insp-glyph " + tone(s, n)}><CanvasIcon name={team ? groupIcon(team) : "globe"} /></i>;
}

const editTie = (id: string, change: (r: Relation) => void): void =>
  editProject((s) => {
    const tie = s.relations.find((r) => r.id === id);
    if (!tie) throw Error("This relationship is gone.");
    change(tie);
  }, { redraw: true });

function KindSelect({ value, onChange, label }: { value: string; onChange: (kind: string) => void; label: string }): React.JSX.Element {
  const kinds = RELATIONS.includes(value) ? RELATIONS : [value, ...RELATIONS];
  return (
    <select className="tie-kind" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      {kinds.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
    </select>
  );
}

function Strength({ tie, name }: { tie: Relation; name: string }): React.JSX.Element {
  const value = tie.strength ?? 0;
  return (
    <span className="tie-strength" role="radiogroup" aria-label={"Strength of tie with " + name}>
      {[1, 2, 3, 4, 5].map((level) => (
        <button key={level} type="button" role="radio" aria-checked={value === level} aria-label={"Strength " + level + " of 5"}
          className={level <= value ? "is-on" : ""}
          onClick={() => editTie(tie.id, (r) => { if (r.strength === level) delete r.strength; else r.strength = level; })} />
      ))}
    </span>
  );
}

function TieRow({ s, n, tie }: { s: Society; n: GraphNode; tie: Relation }): React.JSX.Element | null {
  const outgoing = tie.from === n.id;
  const other = entity(s, outgoing ? tie.to : tie.from);
  if (!other) return null;
  const context = (): void => {
    openTextEditor({
      title: "Context", subtitle: (outgoing ? n.name : other.name) + " " + tie.type.toLowerCase() + " " + (outgoing ? other.name : n.name),
      value: tie.note, hint: "Written into both agents' AGENTS.md and the team's TEAM.md under Relations.",
      onSave: (text) => editTie(tie.id, (r) => { r.note = text.trim(); }),
    });
  };
  return (
    <li className="tie-item" data-relation={tie.id}>
      <button type="button" className="tie-face" data-action="select" data-id={other.id} aria-label={"Open " + other.name}><Face s={s} n={other} /></button>
      <div className="tie-main">
        <div className="tie-line">
          <b className="t-clip" title={other.name}>{other.name}</b>
          <Strength tie={tie} name={other.name} />
        </div>
        <div className="tie-line tie-sub">
          <span className="tie-dir" title={outgoing ? n.name + " to " + other.name : other.name + " to " + n.name}>{outgoing ? "→" : "←"}</span>
          <KindSelect label={"Kind of tie with " + other.name} value={tie.type} onChange={(kind) => editTie(tie.id, (r) => { r.type = kind; })} />
        </div>
        {tie.note && <p className="tie-note">{tie.note}</p>}
      </div>
      <div className="tie-actions">
        <button type="button" className="icon-btn insp-item-x" aria-label={(tie.note ? "Edit context of tie with " : "Add context to tie with ") + other.name}
          title={tie.note ? "Edit context" : "Add context"} onClick={context}><Icon name="document" /></button>
        <button type="button" className="icon-btn insp-item-x" aria-label={"Remove tie with " + other.name} title="Remove tie"
          onClick={() => editProject((project) => {
            project.relations = project.relations.filter((r) => r.id !== tie.id);
            return "Relationship removed.";
          }, { redraw: true })}><Icon name="x" /></button>
      </div>
    </li>
  );
}

function AddTie({ s, n, relations }: { s: Society; n: GraphNode; relations: Relation[] }): React.JSX.Element {
  const linked = new Set(relations.flatMap((r) => [r.from, r.to]));
  const others = entities(s).filter((other) => other.id !== s.id && other.id !== n.id);
  const people = others.filter(isPerson), groups = others.filter((other) => !isPerson(other));
  const [to, setTo] = React.useState("");
  const [kind, setKind] = React.useState(RELATIONS[0] ?? "Consults");
  const add = (): void => {
    if (!to) return;
    editProject((project) => {
      project.relations.push({ id: uid("tie"), from: n.id, to, type: kind, note: "" });
      return "Relationship added.";
    }, { redraw: true });
    setTo("");
  };
  const option = (other: GraphNode): React.JSX.Element =>
    <option key={other.id} value={other.id}>{other.name}{linked.has(other.id) ? " (linked)" : ""}</option>;
  return (
    <div className="tie-add">
      <select aria-label="Tie to" value={to} onChange={(event) => setTo(event.target.value)}>
        <option value="">Tie to…</option>
        {people.length > 0 && <optgroup label="Agents">{people.map(option)}</optgroup>}
        {groups.length > 0 && <optgroup label="Groups">{groups.map(option)}</optgroup>}
      </select>
      <KindSelect label="Kind of new tie" value={kind} onChange={setKind} />
      <button type="button" className="button outline" disabled={!to} onClick={add}><Icon name="plus" />Add</button>
    </div>
  );
}

export function TiesTab({ s, n, relations }: { s: Society; n: GraphNode; relations: Relation[] }): React.JSX.Element {
  const canAdd = n.id !== s.id && entities(s).length > 2;
  return (
    <TabFrame label="Ties" foot={canAdd ? <AddTie s={s} n={n} relations={relations} /> : undefined}>
      <Section title={relations.length ? "Relationships · " + relations.length : "Relationships"}>
        {relations.length
          ? <ul className="tie-list">{relations.map((tie) => <TieRow key={tie.id} s={s} n={n} tie={tie} />)}</ul>
          : <Empty icon="relation">No relationships yet. Add one below to tie this {isPerson(n) ? "agent" : "group"} to others.</Empty>}
      </Section>
    </TabFrame>
  );
}
