// The Phone tab's Feed and Profile, two more views of Moltnet: a post is a message in the public room with a painted
// picture. Moltnet's own touch on stories: a post stays a Moment at the top for three hours of the world's clock, its
// ring draining as it ages, then lives on only in the feed; pressing a Moment brings its post into view. Posts follow
// the ARIA feed pattern, so each one takes focus. The profile shows the person, their rooms and their posts.
import * as React from "react";
import { cardOf, isPost, textOf, type MoltnetInbox, type MoltnetMessage, type Person, type Society } from "@noopolis/model";
import { Empty } from "@noopolis/ui/react";
import { Portrait } from "../shared/index.ts";
import { Avatar, CardImage, clock, phoneName } from "./moltnet-parts.tsx";

// How long a post stays a Moment, in minutes of the world's clock.
const MOMENT = 180;

const postsOf = (inbox: MoltnetInbox): MoltnetMessage[] => inbox.messages.filter((m) => isPost(m, inbox.rooms)).reverse();

interface PostProps { s: Society; inbox: MoltnetInbox; post: MoltnetMessage; at: number; of: number; keep?: (el: HTMLElement | null) => void }

function Post({ s, inbox, post, at, of, keep }: PostProps): React.JSX.Element {
  const card = cardOf(post), author = phoneName(s, inbox, post.from.id);
  return (
    <article ref={keep} className="moltnet-post" data-source={post.source} tabIndex={0} aria-posinset={at} aria-setsize={of}
      aria-label={`${author}, ${clock(post.minute)}`}>
      <div className="moltnet-post-head"><Avatar name={author} id={post.from.id} size="sm" /><strong>{author}</strong><time>{clock(post.minute)}</time></div>
      {card && <CardImage card={card} size={48} />}
      <p>{textOf(post)}</p>
    </article>
  );
}

export function MoltnetFeed({ s, inbox, minute }: { s: Society; inbox: MoltnetInbox; minute: number }): React.JSX.Element {
  const posts = postsOf(inbox), moments = posts.filter((p) => minute - p.minute < MOMENT);
  const shown = React.useRef(new Map<string, HTMLElement>());
  const keep = (id: string) => (el: HTMLElement | null): void => { if (el) shown.current.set(id, el); else shown.current.delete(id); };
  return (
    <>
      {moments.length > 0 && (
        <ul className="moltnet-moments" aria-label="Moments">
          {moments.map((p) => {
            const left = Math.max(0, 1 - (minute - p.minute) / MOMENT), name = phoneName(s, inbox, p.from.id);
            return (
              <li key={p.id} style={{ "--moment-left": left } as React.CSSProperties}>
                <button type="button" onClick={() => shown.current.get(p.id)?.focus()}
                  aria-label={`${name}'s Moment, ${Math.round(left * 100)}% left`} title={`${name}, ${Math.round(left * 100)}% of the Moment left`}>
                  <span className="moltnet-ring"><Avatar name={name} id={p.from.id} /></span>
                  <span>{name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {posts.length ? <div className="moltnet-feed" role="feed" aria-label="Feed">
        {posts.map((p, i) => <Post key={p.id} s={s} inbox={inbox} post={p} at={i + 1} of={posts.length} keep={keep(p.id)} />)}
      </div>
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
      {mine.length ? <div className="moltnet-grid" role="feed" aria-label="Posts">{mine.map((p, i) => {
        const card = cardOf(p);
        return card && <article key={p.id} tabIndex={0} aria-posinset={i + 1} aria-setsize={mine.length} aria-label={`Post at ${clock(p.minute)}`}>
          <CardImage card={card} size={48} /><span>{textOf(p)}</span></article>;
      })}</div> : <Empty icon="phone">{person.name} has not posted yet today.</Empty>}
    </section>
  );
}
