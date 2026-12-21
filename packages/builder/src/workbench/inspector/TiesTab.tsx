// The Ties tab: one compact row per relationship with the other end's face, its kind, strength and context edited in
// place, and a docked footer that adds a tie to another agent or group with one press on its kind.
import * as React from "react";
import {
  COMMON_RELATIONS, RELATIONS, addTie, entities, entity, isMutualTie, isPerson, staffHomeOf, tieSentence, tone, type GraphNode, type Relation,
  type Society,
} from "@noopolis/model";
import { AddRow, CanvasIcon, ChipButton, Empty, Icon, PanelBody, Section } from "@noopolis/ui/react";
import { Avatar, editProject, groupIcon, openTextEditor } from "../shared/index.ts";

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
      title: "Context", subtitle: tieSentence(outgoing ? n.name : other.name, tie.type, outgoing ? other.name : n.name),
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
          <span className="tie-dir" title={isMutualTie(tie.type) ? "Both ways" : outgoing ? n.name + " to " + other.name : other.name + " to " + n.name}>
            {isMutualTie(tie.type) ? "↔" : outgoing ? "→" : "←"}</span>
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

// Who the new tie goes to, then one press on its kind adds it: the common kinds as buttons, any other typed in.
function AddTie({ s, n, relations, target }: { s: Society; n: GraphNode; relations: Relation[]; target?: string | undefined }): React.JSX.Element {
  const linked = new Set(relations.flatMap((r) => [r.from, r.to]));
  const others = entities(s).filter((other) => other.id !== s.id && other.id !== n.id);
  // The homes made for a workplace's staff are no one's to tie to: they stay out of the list.
  const staffHomes = new Set(s.teams.filter((team) => staffHomeOf(s, team)).map((team) => team.id));
  const people = others.filter(isPerson), groups = others.filter((other) => !isPerson(other) && !staffHomes.has(other.id));
  const [to, setTo] = React.useState(others.some((other) => other.id === target) ? target ?? "" : "");
  const [custom, setCustom] = React.useState("");
  const toName = others.find((other) => other.id === to)?.name;
  const add = (kind: string): void => {
    if (!to || !kind.trim()) return;
    editProject((project) => {
      const sentence = tieSentence(n.name, kind, toName ?? "");
      return addTie(project, n.id, to, kind).added ? sentence : "Already tied: " + sentence;
    }, { redraw: true });
    setTo("");
    setCustom("");
  };
  const option = (other: GraphNode): React.JSX.Element =>
    <option key={other.id} value={other.id}>{other.name}{linked.has(other.id) ? " (linked)" : ""}</option>;
  return (
    <div className="add-tie">
      <select aria-label="Tie to" value={to} onChange={(event) => setTo(event.target.value)}>
        <option value="">Tie {n.name} to…</option>
        {people.length > 0 && <optgroup label="Agents">{people.map(option)}</optgroup>}
        {groups.length > 0 && <optgroup label="Groups">{groups.map(option)}</optgroup>}
      </select>
      <div className="tie-kinds" role="group" aria-label={toName ? n.name + " and " + toName + ": add as" : "Pick who first, then how they are tied"}>
        {COMMON_RELATIONS.map((kind) => (
          <ChipButton key={kind} disabled={!to} onClick={() => add(kind)}
            aria-label={toName ? "Add tie: " + n.name + " " + kind.toLowerCase() + " " + toName : kind}>{kind}</ChipButton>
        ))}
      </div>
      <AddRow addLabel="Add this tie" canAdd={Boolean(to && custom.trim())} onAdd={() => add(custom)}>
        <input aria-label="Other kind of tie" list="tie-kinds-more" placeholder="Other kind, such as Mentors" value={custom} disabled={!to}
          onChange={(event) => setCustom(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") add(custom); }} />
        <datalist id="tie-kinds-more">{RELATIONS.filter((kind) => !COMMON_RELATIONS.includes(kind)).map((kind) => <option key={kind}>{kind}</option>)}</datalist>
      </AddRow>
    </div>
  );
}

export function TiesTab({ s, n, relations, target }: { s: Society; n: GraphNode; relations: Relation[]; target?: string | undefined }): React.JSX.Element {
  const canAdd = n.id !== s.id && entities(s).length > 2;
  return (
    <PanelBody label="Ties" foot={canAdd ? <AddTie key={n.id + "/" + (target ?? "")} s={s} n={n} relations={relations} target={target} /> : undefined}>
      <Section title={relations.length ? "Relationships · " + relations.length : "Relationships"}>
        {relations.length
          ? <ul className="tie-list">{relations.map((tie) => <TieRow key={tie.id} s={s} n={n} tie={tie} />)}</ul>
          : <Empty icon="relation">No relationships yet. Pick someone below, then press how they are tied.</Empty>}
      </Section>
    </PanelBody>
  );
}
