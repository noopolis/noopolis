// The phone's screen as it is now: the same PhoneScreen the phone in the person's hand is painted from (phone-screen.ts),
// drawn here at full size with its words. The chats list, the thread they read, the Agora post they look at, or the
// call at their ear. Read-only; the sections below browse the phone.
import * as React from "react";
import { AGORA, MOLTNET, textOf, type MoltnetInbox, type MoltnetMessage, type Person, type Society } from "@noopolis/model";
import { screenPictureKey, type PhoneScreen } from "../../worlds/contract/index.ts";
import { Avatar, CardImage, clock, MoltnetMark, phoneName } from "./moltnet-parts.tsx";
import type { PhoneNow } from "./phone-now.ts";
import { PhoneBulletins } from "./PhoneBulletins.tsx";

const HOLDS: Readonly<Record<PhoneScreen["hold"], string>> = { hand: "In hand", ear: "At the ear", show: "Held out to show", pocket: "In a pocket" };

/** What the person does with the phone, in a line. */
export function phoneLine(now: PhoneNow): string {
  if (now.inboxOnly) return "Phone use unknown";
  if (now.screen.typing) return "Typing a message";
  const { screen, inbox } = now, room = inbox.rooms.find((r) => r.id === screen.room);
  if (screen.hold === "ear") return "On a call with " + (room?.name ?? "someone");
  if (screen.hold === "show") return "Showing a meme";
  if (screen.hold === "pocket") return now.live ? "Phone in a pocket" : "Phone idle, the world is not running";
  if (screen.view === "agora") return "Looking at the " + AGORA;
  if (screen.view === "thread") return "Reading " + (room?.name ?? "a chat");
  return "Looking through the chats";
}

function Thread({ s, inbox, room, self }: { s: Society; inbox: MoltnetInbox; room: string; self: string }): React.JSX.Element {
  const messages = inbox.messages.filter((m) => m.target.id === room).slice(-5), name = inbox.rooms.find((r) => r.id === room)?.name ?? room;
  return (
    <>
      <div className="phone-screen-title"><Avatar name={name} id={room} size="sm" /><strong>{name}</strong></div>
      <ol className="phone-bubbles">
        {messages.map((m) => (
          <li key={m.id} className={m.from.id === self ? "is-mine" : ""}>
            {m.from.id !== self && <span className="phone-bubble-from">{phoneName(s, inbox, m.from.id)}</span>}
            {textOf(m)}
          </li>
        ))}
        {!messages.length && <li className="phone-bubble-empty">No messages yet today</li>}
      </ol>
    </>
  );
}

function Chats({ s, inbox }: { s: Society; inbox: MoltnetInbox }): React.JSX.Element {
  const latest = new Map<string, MoltnetMessage>();
  for (const m of inbox.messages) latest.set(m.target.id, m);
  const rooms = [...latest.values()].reverse().slice(0, 4);
  return (
    <ul className="phone-mini-chats">
      {rooms.map((m) => {
        const name = inbox.rooms.find((r) => r.id === m.target.id)?.name ?? m.target.id;
        return <li key={m.target.id}><Avatar name={name} id={m.target.id} size="sm" /><span><strong>{name}</strong>{phoneName(s, inbox, m.from.id)}: {textOf(m)}</span></li>;
      })}
      {!rooms.length && <li className="phone-bubble-empty">No chats yet today</li>}
    </ul>
  );
}

// A post in the Agora, or the meme held out to show (which has no post).
function Post({ s, inbox, screen }: { s: Society; inbox: MoltnetInbox; screen: PhoneScreen }): React.JSX.Element {
  const post = inbox.agora.find((p) => p.id === screen.post);
  const author = post ? phoneName(s, inbox, post.author) : "A friend";
  return (
    <div className="phone-post">
      <div className="phone-screen-title"><Avatar name={author} id={post?.author ?? "friend"} size="sm" /><strong>{author}</strong></div>
      {screen.card && <CardImage card={screen.card} size={160} />}
      <p>{post ? post.text : "This is us"}</p>
    </div>
  );
}

function Call({ inbox, screen }: { inbox: MoltnetInbox; screen: PhoneScreen }): React.JSX.Element {
  const name = inbox.rooms.find((r) => r.id === screen.room)?.name ?? "Someone";
  return (
    <div className="phone-call">
      <Avatar name={name} id={screen.room ?? name} size="lg" />
      <strong>{name}</strong>
      <span>{MOLTNET} call</span>
    </div>
  );
}

export function PhoneMirror({ society, person, now }: { society: Society; person: Person; now: PhoneNow }): React.JSX.Element {
  const { screen, inbox } = now;
  const hold = now.inboxOnly ? "unknown" : screen.hold;
  return (
    <figure className="phone-mirror" aria-label={person.name + (now.inboxOnly ? "'s inbox preview" : "'s phone screen")}
      data-screen={now.inboxOnly ? undefined : screenPictureKey(screen)} data-view={now.inboxOnly ? "chats" : screen.view}
      data-hold={hold} data-room={now.inboxOnly ? "" : screen.room ?? ""} data-tick={now.tick} data-minute={Math.floor(now.minute)}>
      <div className="phone-frame">
        <div className="phone-status"><span>{clock(now.minute)}</span><MoltnetMark label={screen.view !== "call"} /></div>
        <div className="phone-screen">
          {screen.typing && !now.inboxOnly ? <div className="phone-screen-title">Typing a message…</div>
            : now.inboxOnly ? <Chats s={society} inbox={inbox} /> : screen.view === "call" ? <Call inbox={inbox} screen={screen} />
            : screen.view === "agora" ? <Post s={society} inbox={inbox} screen={screen} />
              : screen.view === "thread" && screen.room ? <Thread s={society} inbox={inbox} room={screen.room} self={person.id} />
                : <Chats s={society} inbox={inbox} />}
        </div>
      </div>
      <figcaption><span className="phone-hold" data-hold={hold}>{now.inboxOnly ? "Inbox preview" : HOLDS[screen.hold]}</span>{phoneLine(now)}</figcaption>
      <PhoneBulletins society={society} person={person} />
    </figure>
  );
}
