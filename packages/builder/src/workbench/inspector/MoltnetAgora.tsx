// The Phone tab's Agora and Profile. The Agora is the public square (model src/agora); the phone is one way to reach it,
// so this is a view on the square as the person's Moltnet carries it: posts from people near their square or whom they
// follow, the answers given so far and each post's reach. Moltnet's own touch on stories: a post stays a Moment at the
// top for three hours of the world's clock, its ring draining as it ages; pressing a Moment brings its post into view.
// Posts follow the ARIA feed pattern, so each one takes focus.
import * as React from "react";
import { AGORA, type MoltnetInbox, type Person, type SeenPost, type Society } from "@noopolis/model";
import { Empty } from "@noopolis/ui/react";
import { Portrait } from "../shared/index.ts";
import { Avatar, CardImage, clock, phoneName } from "./moltnet-parts.tsx";

// How long a post stays a Moment, in minutes of the world's clock.
const MOMENT = 180;

const newestFirst = (inbox: MoltnetInbox): SeenPost[] => [...inbox.agora].reverse();
const seenBy = (reach: number): string => (reach === 1 ? "Seen by 1 person" : `Seen by ${reach} people`);

interface PostProps { s: Society; inbox: MoltnetInbox; post: SeenPost; at: number; of: number; keep?: (el: HTMLElement | null) => void }

function Post({ s, inbox, post, at, of, keep }: PostProps): React.JSX.Element {
  const author = phoneName(s, inbox, post.author);
  return (
    <article ref={keep} className="moltnet-post" data-source={post.source} tabIndex={0} aria-posinset={at} aria-setsize={of}
      aria-label={`${author}, ${clock(post.minute)}`}>
      <div className="moltnet-post-head"><Avatar name={author} id={post.author} size="sm" /><strong>{author}</strong><time>{clock(post.minute)}</time></div>
      {post.card && <CardImage card={post.card} size={192} />}
      <p>{post.text}</p>
      <p className="moltnet-reach">{seenBy(post.reach)}</p>
      {post.replies.length > 0 && (
        <ul className="moltnet-answers" aria-label={`Answers to ${author}`}>
          {post.replies.map((r) => (
            <li key={r.id}><strong>{phoneName(s, inbox, r.author)}</strong> {r.text} <time>{clock(r.minute)}</time></li>
          ))}
        </ul>
      )}
    </article>
  );
}

export function MoltnetAgora({ s, inbox, minute }: { s: Society; inbox: MoltnetInbox; minute: number }): React.JSX.Element {
  const posts = newestFirst(inbox), moments = posts.filter((p) => minute - p.minute < MOMENT);
  const shown = React.useRef(new Map<string, HTMLElement>());
  const keep = (id: string) => (el: HTMLElement | null): void => { if (el) shown.current.set(id, el); else shown.current.delete(id); };
  return (
    <>
      {moments.length > 0 && (
        <ul className="moltnet-moments" aria-label="Moments">
          {moments.map((p) => {
            const left = Math.max(0, 1 - (minute - p.minute) / MOMENT), name = phoneName(s, inbox, p.author);
            return (
              <li key={p.id} style={{ "--moment-left": left } as React.CSSProperties}>
                <button type="button" onClick={() => shown.current.get(p.id)?.focus()}
                  aria-label={`${name}'s Moment, ${Math.round(left * 100)}% left`} title={`${name}, ${Math.round(left * 100)}% of the Moment left`}>
                  <span className="moltnet-ring"><Avatar name={name} id={p.author} /></span>
                  <span>{name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {posts.length ? (
        <div className="moltnet-agora" role="feed" aria-label={AGORA}>
          {posts.map((p, i) => <Post key={p.id} s={s} inbox={inbox} post={p} at={i + 1} of={posts.length} keep={keep(p.id)} />)}
        </div>
      ) : <Empty icon="phone">Nothing in the {AGORA} yet today from this square or the people this phone follows.</Empty>}
    </>
  );
}

export function MoltnetProfile({ s, person, inbox }: { s: Society; person: Person; inbox: MoltnetInbox }): React.JSX.Element {
  const mine = newestFirst(inbox).filter((p) => p.author === person.id);
  const contacts = new Set(inbox.rooms.filter((r) => r.visibility === "private").flatMap((r) => r.members).filter((id) => id !== person.id));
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
        <div><dt>Contacts</dt><dd>{contacts.size}</dd></div>
      </dl>
      {mine.length ? <div className="moltnet-grid" role="feed" aria-label={`Posts in the ${AGORA}`}>{mine.map((p, i) => (
        <article key={p.id} tabIndex={0} aria-posinset={i + 1} aria-setsize={mine.length} aria-label={`Post at ${clock(p.minute)}, ${seenBy(p.reach)}`}>
          {p.card && <CardImage card={p.card} size={64} />}<span>{p.text}</span>
        </article>
      ))}</div> : <Empty icon="phone">{person.name} has not posted in the {AGORA} yet today.</Empty>}
    </section>
  );
}
