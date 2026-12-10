// An agent's voice and starting memories, picked from the Library or written by hand. The voice (SOUL.md) shapes
// everything the agent says in a run; the starting memories (MEMORY.md) land in its memory when a run starts, one
// memory per point.
import * as React from "react";
import type { Person } from "@noopolis/model";
import { Card, DocRow, Row, Section } from "@noopolis/ui/react";
import { profilePresets, type CatalogItem, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { editProject, openTextEditor, useTechnicalDetails } from "../shared/index.ts";

const CUSTOM = "custom";

// A Markdown document's prose, without its headings, for the short preview.
const prose = (text: string): string => text.split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#")).join(" ");

/** Writes one of an agent's documents; empty text removes it. */
export const writeDoc = (id: string, field: "soul" | "seed", next: string | undefined): void => editProject((society) => {
  const agent = society.people.find((p) => p.id === id);
  if (!agent) throw Error("This agent is no longer in the project.");
  if (next?.trim()) agent[field] = next;
  else delete agent[field];
});

// A select of the Library's presets for one document, with Custom when the text is the agent's own.
function PresetSelect({ person, field, presets, id, label, none }: {
  person: Person; field: "soul" | "seed"; presets: readonly CatalogItem[]; id: string; label: string; none: string;
}): React.JSX.Element {
  const text = person[field]?.trim() ?? "";
  const chosen = text ? presets.find((preset) => preset.text?.trim() === text) : undefined;
  const value = !text ? "" : chosen ? chosen.id : CUSTOM;
  return (
    <select id={id} className="ds-inline" aria-label={label} value={value}
      onChange={(event) => { if (event.target.value !== CUSTOM) writeDoc(person.id, field, presets.find((preset) => preset.id === event.target.value)?.text); }}>
      <option value="">{none}</option>
      {presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
      {value === CUSTOM && <option value={CUSTOM}>Their own</option>}
    </select>
  );
}

const VOICE_NOTE = "Shapes everything they say in a run: their own lines, their talk with others and the narration about them.";

export function VoicePicker({ person, data }: { person: Person; data: LibraryWorkspace }): React.JSX.Element {
  const presets = profilePresets(data, "personality");
  const text = person.soul?.trim() ?? "";
  const edit = (): void => {
    openTextEditor({
      title: "Voice", subtitle: person.name, value: person.soul ?? "", mono: true, hint: VOICE_NOTE,
      onSave: (next) => writeDoc(person.id, "soul", next),
    });
  };
  return (
    <Section title="Voice">
      <Card>
        <Row label="Voice" htmlFor="mind-soul">
          <PresetSelect person={person} field="soul" presets={presets} id="mind-soul" label="Voice" none="No voice" />
        </Row>
        <DocRow title="How they speak" preview={prose(text)} missing="Not written yet" hint={VOICE_NOTE} onEdit={edit} />
      </Card>
    </Section>
  );
}

export function StartingSet({ person, data }: { person: Person; data: LibraryWorkspace }): React.JSX.Element {
  return (
    <Row label="Start from" htmlFor="mind-seed" hint="A set of memories from the Library. Picking one replaces the starting memories.">
      <PresetSelect person={person} field="seed" presets={profilePresets(data, "memory")} id="mind-seed" label="Starting memories" none="Nothing" />
    </Row>
  );
}
