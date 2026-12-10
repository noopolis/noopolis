// An agent's Memory tab: one list of everything it remembers. Starting memories are saved in the design (MEMORY.md,
// one memory per point) and land in its memory when a run starts; learned ones come from runs in this browser and
// stay here. Both are added and edited in place; secrets are marked.
import * as React from "react";
import { memoryEntries, type Person, type Society } from "@noopolis/model";
import { Card, Empty, Icon, PanelBody, Section } from "@noopolis/ui/react";
import type { LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { askMind, type MindMemory, type ViewState } from "../shared/index.ts";
import { useMindMemories } from "./MindActivity.tsx";
import { StartingSet, writeDoc } from "./MindPresets.tsx";
import { RecallPacket } from "./Overview.tsx";

interface Entry { key: string; text: string; starting: boolean; index: number; memory?: MindMemory }

/** Starting memories as a MEMORY.md list, one point each. */
export const startingText = (entries: readonly string[]): string => entries.map((entry) => "- " + entry.replace(/\s+/gu, " ").trim()).join("\n");

function MemoryRow({ entry, onSave, onRemove }: { entry: Entry; onSave: (text: string) => Promise<void>; onRemove?: (() => void) | undefined }): React.JSX.Element {
  const [draft, setDraft] = React.useState<string | null>(null);
  const kind = entry.starting ? "Starting" : "Learned";
  const save = (): void => {
    const text = draft?.trim();
    if (!text || text === entry.text) return setDraft(null);
    void onSave(text).then(() => setDraft(null));
  };
  return (
    <li className="mind-memory" data-memory-id={entry.memory?.id} data-memory-kind={entry.starting ? "starting" : "learned"}>
      <Icon name={entry.memory?.secret ? "key" : "memory"} />
      <div className="mind-memory-body">
        <div className="mind-memory-tags">
          <span className="mind-memory-tag">{kind}</span>
          {entry.memory?.secret && <span className="mind-memory-tag secret" title="Kept from others when they recall">Secret</span>}
        </div>
        {draft === null
          ? <p>{entry.text}</p>
          : <form className="mind-memory-edit" onSubmit={(event) => { event.preventDefault(); save(); }}>
            <textarea aria-label={"Edit memory: " + entry.text} value={draft} rows={3} autoFocus
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") { event.stopPropagation(); setDraft(null); }
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); save(); }
              }} />
            <div className="mind-memory-actions">
              <button type="button" className="button quiet" onClick={() => setDraft(null)}>Cancel</button>
              <button type="submit" className="button outline">Save</button>
            </div>
          </form>}
      </div>
      {draft === null && <span className="mind-memory-buttons">
        <button type="button" className="icon-btn" aria-label={"Edit memory: " + entry.text} title="Edit" onClick={() => setDraft(entry.text)}><Icon name="edit" /></button>
        {onRemove && <button type="button" className="icon-btn" aria-label={"Remove memory: " + entry.text} title="Remove" onClick={onRemove}><Icon name="x" /></button>}
      </span>}
    </li>
  );
}

export function MemoryTab({ society, person, ui, data }: { society: Society; person: Person; ui: ViewState; data: LibraryWorkspace }): React.JSX.Element {
  const { memories, reload, error } = useMindMemories(society, person);
  const [note, setNote] = React.useState("");
  const starting = memoryEntries(person.seed ?? "");
  const writeStarting = (next: readonly string[]): void => writeDoc(person.id, "seed", next.length ? startingText(next) : undefined);
  const entries: Entry[] = [
    ...starting.map((text, index): Entry => ({ key: "start-" + index + text, text, starting: true, index })),
    // A run plants the starting memories in its memory; those show once, as starting.
    ...(memories ?? []).filter((memory) => !starting.includes(memory.text.trim()))
      .map((memory, index): Entry => ({ key: memory.id, text: memory.text, starting: false, index, memory })),
  ];
  const saveLearned = async (id: string, text: string): Promise<void> => {
    try { await askMind(society.id, { op: "edit-memory", agent: person.id, memoryId: id, text }); } finally { reload(); }
  };
  return (
    <PanelBody label="Memory">
      <Section title={entries.length ? "Memories · " + entries.length : "Memories"} label="Memories">
        <Card><StartingSet person={person} data={data} /></Card>
        <form className="mind-add" onSubmit={(event) => {
          event.preventDefault();
          const text = note.trim();
          if (!text) return;
          writeStarting([...starting, text]);
          setNote("");
        }}>
          <input aria-label="New memory" value={note} placeholder="Add a memory" onChange={(event) => setNote(event.target.value)} />
          <button type="submit" className="button outline" disabled={!note.trim()}><Icon name="plus" />Add</button>
        </form>
        <ul className="mind-memories" data-mind-memories={memories === null ? "loading" : String(memories.length)} data-starting-memories={starting.length} aria-label="Memories">
          {entries.map((entry) => entry.starting
            ? <MemoryRow key={entry.key} entry={entry}
              onSave={async (text) => writeStarting(starting.map((old, index) => (index === entry.index ? text : old)))}
              onRemove={() => writeStarting(starting.filter((_, index) => index !== entry.index))} />
            : <MemoryRow key={entry.key} entry={entry} onSave={(text) => saveLearned(entry.memory?.id ?? "", text)} />)}
          {memories === null && <li className="ds-note" aria-busy="true">Loading what they learned…</li>}
          {memories !== null && !entries.length && <li><Empty icon="memory">Nothing yet. Add what they know from the start; what they learn in a run shows here too.</Empty></li>}
        </ul>
        <p className="ds-note">Starting memories are saved with the design and given to them when a run starts. Learned ones come from runs in this browser and stay in it.</p>
      </Section>
      <RecallPacket n={person} ui={ui} />
      {error && <p className="ds-error" role="alert">{error}</p>}
    </PanelBody>
  );
}
