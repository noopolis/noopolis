// The Phone tab's Feed and Profile, two more views of Moltnet: a post is a message in the public room with a painted
// picture. Moltnet's own touch on stories: a post stays a Moment at the top for three hours of the world's clock, its
// ring draining as it ages, then lives on only in the feed. The profile shows the person, their rooms and their posts.
import * as React from "react";
import { cardOf, isPost, textOf, type MoltnetInbox, type MoltnetMessage, type Person, type Society } from "@noopolis/model";
import { Empty } from "@noopolis/ui/react";
import { Portrait } from "../shared/index.ts";
import { Avatar, CardImage, clock, phoneName } from "./moltnet-parts.tsx";

// How long a post stays a Moment, in minutes of the world's clock.
const MOMENT = 180;

const postsOf = (inbox: MoltnetInbox): MoltnetMessage[] => inbox.messages.filter((m) => isPost(m, inbox.rooms)).reverse();

function Post({ s, inbox, post }: { s: Society; inbox: MoltnetInbox; post: MoltnetMessage }): React.JSX.Element {
  const card = cardOf(post), author = phoneName(s, inbox, post.from.id);
  return (
    <li className="moltnet-post" data-source={post.source}>
      <div className="moltnet-post-head"><Avatar name={author} id={post.from.id} size="sm" /><strong>{author}</strong><time>{clock(post.minute)}</time></div>
      {card && <CardImage card={card} size={48} />}
      <p>{textOf(post)}</p>
    </li>
  );
}

export function MoltnetFeed({ s, inbox, minute }: { s: Society; inbox: MoltnetInbox; minute: number }): React.JSX.Element {
  const posts = postsOf(inbox), moments = posts.filter((p) => minute - p.minute < MOMENT);
  return (
    <>
      {moments.length > 0 && (
        <ul className="moltnet-moments" aria-label="Moments">
          {moments.map((p) => {
            const left = Math.max(0, 1 - (minute - p.minute) / MOMENT), name = phoneName(s, inbox, p.from.id);
            return (
              <li key={p.id} style={{ "--moment-left": left } as React.CSSProperties} title={`${name}, ${Math.round(left * 100)}% of the Moment left`}>
                <span className="moltnet-ring"><Avatar name={name} id={p.from.id} /></span>
                <span>{name}</span>
              </li>
            );
          })}
        </ul>
      )}
      {posts.length ? <ol className="moltnet-feed" aria-label="Feed">{posts.map((p) => <Post key={p.id} s={s} inbox={inbox} post={p} />)}</ol>
        : <Empty icon="phone">No posts yet today from the people this phone follows.</Empty>}
    </>
  );
}

export function MoltnetProfile({ s, person, inbox }: { s: Society; person: Person; inbox: MoltnetInbox }): React.JSX.Element {
  const mine = postsOf(inbox).filter((p) => p.from.id === person.id);
  const following = new Set(inbox.rooms.filter((r) => r.visibility === "private").flatMap((r) => r.members).filter((id) => id !== person.id));
  const groups = inbox.rooms.filter((r) => r.kind === "room" && r.visibility === "private");
  return (
    <section className="moltnet-profile" aria-label={person.name + "'s profile"}>
      <header>
        <Portrait agent={person} society={s} />
        <div><strong>{person.name}</strong><span>{person.role || "Lives here"}</span></div>
      </header>
      <dl className="moltnet-counts">
        <div><dt>Posts today</dt><dd>{mine.length}</dd></div>
        <div><dt>Groups</dt><dd>{groups.length}</dd></div>
        <div><dt>Contacts</dt><dd>{following.size}</dd></div>
      </dl>
      {mine.length ? <ul className="moltnet-grid" aria-label="Posts">{mine.map((p) => {
        const card = cardOf(p);
        return card && <li key={p.id}><CardImage card={card} size={48} /><span>{textOf(p)}</span></li>;
      })}</ul> : <Empty icon="phone">{person.name} has not posted yet today.</Empty>}
    </section>
  );
}
