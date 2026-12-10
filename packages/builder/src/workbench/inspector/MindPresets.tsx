// An agent's voice and starting memory in its Mind tab, picked from the Library or written by hand. The voice (SOUL.md)
// shapes everything the agent says in a run; the starting memory (MEMORY.md) lands in its Mneme bank when a run starts,
// one memory per point.
import * as React from "react";
import { memoryEntries, type Person } from "@noopolis/model";
import { Card, DocRow, Icon, Row, Section } from "@noopolis/ui/react";
import { profilePresets, type CatalogItem, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { editProject, openTextEditor, useTechnicalDetails } from "../shared/index.ts";

const FIELDS = {
  soul: {
    kind: "personality", title: "Voice", none: "No voice", file: "SOUL.md", plain: "Voice text",
    note: "Shapes everything this agent says in a run: its own lines, its talk with others and the narration about it.",
  },
  seed: {
    kind: "memory", title: "Starting memory", none: "No starting memory", file: "MEMORY.md", plain: "Memory notes",
    note: "Each point lands in this agent's memory when a run starts.",
  },
} as const;
type Field = keyof typeof FIELDS;
const CUSTOM = "custom";

// A Markdown document's prose, without its headings, for the short preview.
const prose = (text: string): string => text.split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#")).join(" ");

const counted = (n: number): string => (n ? n + (n === 1 ? " memory" : " memories") + " for the first wake" : "");

function Picker({ person, field, presets }: { person: Person; field: Field; presets: readonly CatalogItem[] }): React.JSX.Element {
  const spec = FIELDS[field];
  // File names only with technical details on.
  const technical = useTechnicalDetails(), file = technical ? spec.file : spec.plain;
  const text = person[field]?.trim() ?? "";
  const chosen = text ? presets.find((preset) => preset.text?.trim() === text) : undefined;
  const value = !text ? "" : chosen ? chosen.id : CUSTOM;
  const write = (next: string | undefined): void => editProject((society) => {
    const agent = society.people.find((p) => p.id === person.id);
    if (!agent) throw Error("This agent is no longer in the project.");
    if (next?.trim()) agent[field] = next;
    else delete agent[field];
  });
  const edit = (): void => {
    openTextEditor({
      title: file, subtitle: person.name + " · " + spec.title, value: person[field] ?? "", mono: true,
      hint: (technical ? "agents/" + person.id + "/" + spec.file + ". " : "") + spec.note, onSave: write,
    });
  };
  const id = "mind-" + field;
  const entries = field === "seed" ? memoryEntries(text) : [];
  return (
    <Section title={spec.title}>
      <Card>
        <Row label={spec.title} htmlFor={id}>
          <select id={id} className="ds-inline" aria-label={spec.title} value={value}
            onChange={(event) => { if (event.target.value !== CUSTOM) write(presets.find((preset) => preset.id === event.target.value)?.text); }}>
            <option value="">{spec.none}</option>
            {presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
            {value === CUSTOM && <option value={CUSTOM}>Custom</option>}
          </select>
        </Row>
        <DocRow title={file} meta={chosen?.name ?? "Custom"} preview={field === "soul" ? prose(text) : counted(entries.length)}
          missing={technical ? "No " + spec.file : "Nothing written yet"} hint={spec.note} onEdit={edit} />
        {entries.length > 0 && (
          <ul className="mind-memories" data-starting-memories={entries.length} aria-label="Starting memories">
            {entries.map((entry, index) => <li key={index} className="mind-memory"><Icon name="memory" /><p>{entry}</p></li>)}
          </ul>
        )}
      </Card>
      <p className="ds-note">{spec.note}</p>
    </Section>
  );
}

export function MindPresets({ person, data }: { person: Person; data: LibraryWorkspace }): React.JSX.Element {
  return (
    <>
      <Picker person={person} field="soul" presets={profilePresets(data, FIELDS.soul.kind)} />
      <Picker person={person} field="seed" presets={profilePresets(data, FIELDS.seed.kind)} />
    </>
  );
}
