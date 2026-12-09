// What a mind did in this browser's runs: who it talked to and what was said on Moltnet, and the memories Mneme keeps.
import * as React from "react";
import type { Person, Society } from "@noopolis/model";
import { Icon } from "../../ui/components.ts";
import { Avatar, openTextEditor, type MindHistory, type MindMemory } from "../shared/index.ts";
import { Empty, Section } from "./kit.tsx";

function Who({ society, id }: { society: Society; id: string }): React.JSX.Element {
  const person = society.people.find((p) => p.id === id);
  return person ? <Avatar society={society} agent={person} /> : <span className="avatar insp-initial">{id.slice(0, 1).toUpperCase()}</span>;
}

export function Conversations({ society, history }: { society: Society; history: MindHistory }): React.JSX.Element {
  const name = (id: string): string => society.people.find((p) => p.id === id)?.name ?? id;
  return (
    <>
      <Section title="Talked to">
        <ul className="mind-contacts" data-mind-contacts aria-label="Talked to">
          {history.contacts.length
            ? history.contacts.map((id) => (
              <li key={id}><button type="button" className="mind-contact" data-action="select" data-id={id}><Who society={society} id={id} /><span className="t-clip" title={name(id)}>{name(id)}</span></button></li>
            ))
            : <li><Empty icon="people">No one yet. Contacts appear once this mind talks on Moltnet.</Empty></li>}
        </ul>
      </Section>
      <Section title={history.messages.length ? "Messages · " + history.messages.length : "Messages"}>
        <ol className="mind-messages" data-mind-messages aria-label="Messages">
          {history.messages.length
            ? history.messages.map((message, index) => (
              <li key={message.room + index} className="mind-message">
                <Who society={society} id={message.from} />
                <div>
                  <div className="mind-message-head"><b className="t-clip" title={name(message.from)}>{name(message.from)}</b><small className="t-clip">#{message.room}</small></div>
                  <p>{message.text}</p>
                </div>
              </li>
            ))
            : <li><Empty icon="relation">No messages in this run.</Empty></li>}
        </ol>
      </Section>
    </>
  );
}

export function Memories({ person, memories, onSave, onAdd }: {
  person: Person;
  memories: MindMemory[] | null;
  onSave: (id: string, text: string) => Promise<void>;
  onAdd: (text: string) => Promise<void>;
}): React.JSX.Element {
  const [note, setNote] = React.useState("");
  const edit = (memory: MindMemory): void => {
    openTextEditor({
      title: "Memory", subtitle: person.name + " · in this browser", value: memory.text,
      hint: "Saved through Daimon's memory tools into this browser's Mneme ledger.",
      onSave: (text) => onSave(memory.id, text.trim()),
    });
  };
  return (
    <Section title={memories?.length ? "Memories in this browser · " + memories.length : "Memories in this browser"}>
      <form className="mind-add" onSubmit={(event) => {
        event.preventDefault();
        const text = note.trim();
        if (text) void onAdd(text).then(() => setNote(""));
      }}>
        <input aria-label="New memory" value={note} placeholder="Add a memory for this agent" onChange={(event) => setNote(event.target.value)} />
        <button type="submit" className="button outline" disabled={!note.trim()}><Icon name="plus" />Add</button>
      </form>
      <ul className="mind-memories" data-mind-memories={memories === null ? "loading" : String(memories.length)} aria-label="Memories">
        {memories?.map((memory) => (
          <li key={memory.id} className="mind-memory" data-memory-id={memory.id}>
            <Icon name="memory" />
            <p>{memory.text}</p>
            <button type="button" className="icon-btn" aria-label={"Edit memory: " + memory.text} title="Edit memory" onClick={() => edit(memory)}><Icon name="edit" /></button>
          </li>
        ))}
        {memories === null && <li className="insp-note" aria-busy="true">Loading memories…</li>}
        {memories?.length === 0 && <li><Empty icon="memory">No memories yet. Runs and notes you add land here.</Empty></li>}
      </ul>
    </Section>
  );
}
