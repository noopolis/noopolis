// A person's inner mind in its Mind tab: the parts that argue privately before the person speaks (saved in the project
// as person.mind.parts), the one model they all think on, and the councils they held in this browser's run. Parts
// have no bodies: they never walk the map and nobody in the world hears them.
import * as React from "react";
import { MAX_MIND_PARTS, innerParts, jungianParts, partId, setInnerModel, setInnerParts, type JungianPole, type MindPart, type Person, type Society } from "@noopolis/model";
import { AddRow, Card, DocRow, Empty, Icon, InlineText, Row, Section } from "@noopolis/ui/react";
import { askMind, editProject, innerRunModel, ModelChoice, onMindEvent, openTextEditor, useConfiguredModels, type MindCouncil } from "../shared/index.ts";

const PRESETS: readonly { pole: JungianPole; label: string }[] = [
  { pole: "animus", label: "Jungian, with Animus" },
  { pole: "anima", label: "Jungian, with Anima" },
];

const editParts = (id: string, change: (person: Person) => void): void =>
  editProject((society) => {
    const person = society.people.find((p) => p.id === id);
    if (!person) throw Error("This agent is no longer in the project.");
    change(person);
  });

function PartRow({ person, part, onChange, onRemove }: { person: Person; part: MindPart; onChange: (next: MindPart) => void; onRemove: () => void }): React.JSX.Element {
  const edit = (): void => {
    openTextEditor({
      title: part.name + "'s voice", subtitle: person.name + " · inner part", value: part.voice,
      hint: "Who this part is and what it pushes for. Only " + person.name + "'s other parts hear it.",
      onSave: (voice) => onChange({ ...part, voice: voice.trim() }),
    });
  };
  return (
    <li className="inner-part" data-inner-part={part.id}>
      <div className="inner-part-head">
        <InlineText label={"Name of part " + part.name} value={part.name} required onCommit={(name) => onChange({ ...part, name })} />
        <button type="button" className="icon-btn" aria-label={"Remove part " + part.name} title="Remove part" onClick={onRemove}><Icon name="trash" /></button>
      </div>
      <DocRow title={part.name + "'s voice"} meta="Voice" preview={part.voice} missing="No voice" hint="What this part pushes for." onEdit={edit} />
    </li>
  );
}

/** The person's inner parts and their one model. */
export function InnerMind({ society, person, llm }: { society: Society; person: Person; llm: boolean }): React.JSX.Element {
  const parts = innerParts(person);
  const [preset, setPreset] = React.useState<JungianPole>("animus");
  const [added, setAdded] = React.useState("");
  // Re-renders when Settings > Providers changes, so the model and the quiet note follow it.
  const models = useConfiguredModels();
  const write = (next: readonly MindPart[]): void => editParts(person.id, (p) => setInnerParts(p, next));
  if (!parts.length) {
    return (
      <Section title="Inner mind" label="Inner mind">
        <Card>
          <p className="ds-card-note">{person.name + " speaks with one voice. Give " + person.name + " an inner mind: parts that argue privately before each line said aloud."}</p>
          <Row label="Start from" htmlFor="inner-preset">
            <select id="inner-preset" className="ds-inline" aria-label="Inner mind preset" value={preset}
              onChange={(event) => setPreset(event.target.value === "anima" ? "anima" : "animus")}>
              {PRESETS.map((entry) => <option key={entry.pole} value={entry.pole}>{entry.label}</option>)}
            </select>
          </Row>
          <button type="button" className="button outline" data-inner-give onClick={() => write(jungianParts(preset))}><Icon name="plus" />Give an inner mind</button>
        </Card>
      </Section>
    );
  }
  const run = innerRunModel(society, person);
  return (
    <Section title={"Inner mind · " + parts.length + " parts"} label="Inner mind">
      <Card>
        <p className="ds-card-note">{"The parts argue privately, then " + person.name + " says one line aloud. They have no bodies, never walk the map, and nobody else hears them."}</p>
        {!models.length ? null : llm
          ? <p className="ds-note" data-inner-model={run?.ref ?? ""}>All parts think on {person.name}'s model, picked under Exported agent{run ? "" : " or, until then, the first chat model in Providers"}.</p>
          : (
            <Row label="Model" htmlFor="inner-model" hint={"One model for the whole person: every part and " + person.name + "'s line."}>
              <ModelChoice id="inner-model" name="inner-model" label="Inner mind model" none="First chat model in Providers" value={person.mind?.model ?? ""}
                onChange={(ref) => editParts(person.id, (p) => setInnerModel(p, ref || undefined))} />
            </Row>
          )}
        {!run && <p className="ds-error" role="status" data-inner-quiet>{"No chat model is set up, so the parts stay quiet and " + person.name + " follows the rules. Set one up in Settings > Providers."}</p>}
        <ul className="inner-parts" aria-label="Inner parts">
          {parts.map((part) => (
            <PartRow key={part.id} person={person} part={part}
              onChange={(next) => write(parts.map((old) => (old.id === part.id ? next : old)))}
              onRemove={() => write(parts.filter((old) => old.id !== part.id))} />
          ))}
        </ul>
        {parts.length < MAX_MIND_PARTS && (
          <AddRow addLabel="Add part" canAdd={!!added.trim()} onAdd={() => { write([...parts, { id: partId(added, parts), name: added.trim(), voice: "" }]); setAdded(""); }}>
            <input className="ds-inline" aria-label="New part name" placeholder="New part, such as Inner child" value={added} onChange={(event) => setAdded(event.target.value)} />
          </AddRow>
        )}
        <button type="button" className="button quiet" onClick={() => write([])}>Remove inner mind</button>
      </Card>
    </Section>
  );
}

/** Every council the person's parts held in this browser's run, newest first: who pushed for what and whom it followed.
 * `onOpen` opens what was behind the line a council settled on. */
export function Councils({ society, person, onOpen }: { society: Society; person: Person; onOpen?: (council: MindCouncil) => void }): React.JSX.Element | null {
  const [councils, setCouncils] = React.useState<MindCouncil[]>([]);
  React.useEffect(() => {
    let live = true;
    void askMind(society.id, { op: "councils", agent: person.id }).then((value) => { if (live && Array.isArray(value)) setCouncils(value as MindCouncil[]); }, () => undefined);
    const stop = onMindEvent((projectId, event) => {
      const council = event.council;
      if (projectId === society.id && event.kind === "council" && council?.agent === person.id) setCouncils((old) => [...old, council]);
    });
    return () => { live = false; stop(); };
  }, [society.id, person.id]);
  if (!innerParts(person).length) return null;
  return (
    <Section title={councils.length ? "Inner council · " + councils.length : "Inner council"} label="Inner council">
      <ol className="inner-councils" data-inner-councils={councils.length} aria-label="Inner councils">
        {councils.length ? [...councils].reverse().map((council) => (
          <li key={council.beat + council.said} className="inner-council">
            <div className="mind-message-head"><b>{council.time}</b><small>{"followed " + (council.winner || "no one")}</small></div>
            {council.note && <p className="inner-council-note" data-council-note>{council.note + "."}</p>}
            {council.heard.length > 0 && <p className="inner-council-heard">{council.heard.at(-1)}</p>}
            <ul aria-label="Pushes">
              {council.pushes.map((push) => (
                <li key={push.part} className="inner-push" data-winner={push.part === council.winner ? "true" : undefined}>
                  <b>{push.part + (push.part === council.winner ? " (won)" : "")}</b> {push.text}
                </li>
              ))}
            </ul>
            <p className="inner-council-said"><Icon name="relation" />{person.name + " said: " + council.said}</p>
            {onOpen && <button type="button" className="said-line-open" data-council-open={council.beat} onClick={() => onOpen(council)}
              aria-label={"See the prompt behind " + person.name + "'s line at " + council.time}>See prompt</button>}
          </li>
        )) : <li><Empty icon="people">No council yet. The parts meet before each line once the session plays.</Empty></li>}
      </ol>
    </Section>
  );
}
