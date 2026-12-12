// The Phone tab's Chats: every room and direct conversation on the person's Moltnet, newest talk first, and one opened
// in place (no dialog) with its messages, who wrote them and when, and a painted picture where one was sent. Each
// message carries where it came from: the run's in-browser Moltnet, the person's seeded day, or another source.
import * as React from "react";
import { cardOf, isPost, textOf, type MoltnetInbox, type MoltnetRoom, type Society } from "@noopolis/model";
import { Empty } from "@noopolis/ui/react";
import { Avatar, CardImage, clock, phoneName } from "./moltnet-parts.tsx";

const KINDS: Readonly<Record<MoltnetRoom["topic"], string>> = {
  family: "Family", household: "Home", neighbours: "Building", work: "Work", partner: "Partner", friend: "Friend", public: "Everyone", other: "Group",
};

function Thread({ s, inbox, room, self, back }: { s: Society; inbox: MoltnetInbox; room: MoltnetRoom; self: string; back: () => void }): React.JSX.Element {
  const messages = inbox.messages.filter((m) => m.target.id === room.id);
  const backRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => backRef.current?.focus(), [room.id]);
  return (
    <section className="moltnet-thread" aria-label={room.name} data-room={room.id}>
      <header className="moltnet-thread-head">
        <button ref={backRef} type="button" className="moltnet-back" onClick={back}>All chats</button>
        <Avatar name={room.name} id={room.id} />
        <div><strong>{room.name}</strong><span>{room.kind === "dm" ? KINDS[room.topic] : `${room.members.length} members`}</span></div>
      </header>
      {messages.length ? (
        <ol className="moltnet-messages">
          {messages.map((m) => {
            const card = cardOf(m), mine = m.from.id === self;
            return (
              <li key={m.id} className={mine ? "is-mine" : ""} data-source={m.source}>
                {!mine && <span className="moltnet-from">{phoneName(s, inbox, m.from.id)}</span>}
                {card && <CardImage card={card} size={48} />}
                <p>{textOf(m)}</p>
                <time>{clock(m.minute)}{m.source === "run" ? " · from the run" : ""}</time>
              </li>
            );
          })}
        </ol>
      ) : <Empty icon="chat">Nothing has been said here yet today.</Empty>}
    </section>
  );
}

export function MoltnetChats({ s, inbox, self, open, onOpen }: { s: Society; inbox: MoltnetInbox; self: string; open: string | null;
  onOpen: (room: string | null) => void }): React.JSX.Element {
  const room = open ? inbox.rooms.find((r) => r.id === open) : undefined;
  if (room) return <Thread s={s} inbox={inbox} room={room} self={self} back={() => onOpen(null)} />;
  const talk = inbox.messages.filter((m) => !isPost(m, inbox.rooms));
  const last = new Map(talk.map((m) => [m.target.id, m]));
  const rooms = inbox.rooms.filter((r) => r.visibility === "private")
    .sort((a, b) => (last.get(b.id)?.minute ?? -1) - (last.get(a.id)?.minute ?? -1));
  return (
    <ul className="moltnet-rooms" aria-label="Chats">
      {rooms.map((r) => {
        const latest = last.get(r.id);
        return (
          <li key={r.id}>
            <button type="button" className="moltnet-room" onClick={() => onOpen(r.id)} data-room={r.id} data-kind={r.kind}>
              <Avatar name={r.name} id={r.id} />
              <span className="moltnet-room-text">
                <strong>{r.name}</strong>
                <span>{latest ? `${r.kind === "room" ? phoneName(s, inbox, latest.from.id) + ": " : ""}${textOf(latest)}` : KINDS[r.topic]}</span>
              </span>
              {latest && <time>{clock(latest.minute)}</time>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
