// An organization's chat (its Chat tab): the Moltnet rooms it talks in during a run (each place where its people talk
// aloud, the networks it reaches, the rooms it declares and its members' direct messages) and each room's messages as
// they come, at the moment the timeline shows. A speaker's name follows them in the world. The choice above it sets
// where talk shows: in bubbles over the world, here, or both.
import * as React from "react";
import { orgChat, type ChatMessage, type ChatRoomKind, type OrgChatRoom, type Society, type Team } from "@noopolis/model";
import type { IconName } from "@noopolis/ui";
import { Action, Empty, Icon, PanelBody, Segmented } from "@noopolis/ui/react";
import { Avatar, chatMessages, onChat, onReplayTick, quietTalkers, replayTick, TALK_SHOWS, useConfiguredModels, useTalkShows } from "../shared/index.ts";

const EVERYTHING = "";
// The newest messages a room shows; older ones stay in the run's record.
const SHOWN = 200;
const KIND: Record<ChatRoomKind, [string, IconName]> = {
  place: ["In person", "people"], network: ["Network", "globe"], direct: ["Direct messages", "phone"], declared: ["Set up for export", "org"],
};

/** Messages of the organization, redrawn at most once a frame however busy its rooms are. */
function useOrgChat(society: Society, team: Team): ReturnType<typeof orgChat> {
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    let frame = 0;
    const redraw = (): void => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; setVersion((n) => n + 1); }); };
    const offChat = onChat((projectId) => { if (projectId === society.id) redraw(); });
    const offTick = onReplayTick(redraw);
    return () => { offChat(); offTick(); cancelAnimationFrame(frame); };
  }, [society.id]);
  return React.useMemo(() => orgChat(society, team.id, chatMessages(society.id)), [society, team.id, version]);
}

const follow = (id: string, name: string): void => {
  // Following the same person again would stop it: a name clicked twice keeps them followed.
  if (document.querySelector<HTMLElement>(".orbit-pane")?.dataset["following"] === id) return;
  window.dispatchEvent(new CustomEvent("noopolis:follow-agent", { detail: { id, name } }));
};

function Message({ society, message, room }: { society: Society; message: ChatMessage; room?: string | undefined }): React.JSX.Element {
  const person = society.people.find((p) => p.id === message.agent);
  const name = person?.name ?? message.agent;
  const where = [room, message.spot].filter(Boolean).join(" · ");
  return (
    <li className="mind-message org-chat-message" data-chat-room={message.room} data-chat-agent={message.agent}>
      {person ? <Avatar society={society} agent={person} /> : <span className="avatar insp-initial">{name.slice(0, 1).toUpperCase()}</span>}
      <div>
        <div className="mind-message-head">
          <button type="button" className="org-chat-name t-clip" title={"Follow " + name + " in the world"} onClick={() => follow(message.agent, name)}>{name}</button>
          {where && <small className="t-clip">{where}</small>}
          {message.time && <time>{message.time}</time>}
        </div>
        <p>{message.text}</p>
      </div>
    </li>
  );
}

/** Said plainly when people here have a voice but no chat model is set up, so nobody talks, with the way to set one up. */
function NoModel({ society }: { society: Society }): React.JSX.Element | null {
  useConfiguredModels();
  const quiet = quietTalkers(society);
  if (!quiet.length) return null;
  return (
    <div className="org-chat-no-model" role="status" data-chat-no-model={quiet.length}>
      <p><Icon name="alert" /><span>No chat model is set up, so {quiet.length === 1 ? quiet[0]?.name + " stays" : "the " + quiet.length + " people with a voice stay"} quiet.</span></p>
      <Action action="app-settings" id="providers" label="Set up a model" className="button ink" />
    </div>
  );
}

function RoomList({ rooms, total, chosen, choose }: { rooms: OrgChatRoom[]; total: number; chosen: string; choose: (id: string) => void }): React.JSX.Element {
  const row = (id: string, name: string, kind: string, icon: IconName, count: number): React.JSX.Element => (
    <li key={id}>
      <button type="button" className={"org-chat-room" + (chosen === id ? " is-active" : "")} aria-pressed={chosen === id} data-chat-room-id={id}
        onClick={() => choose(id)}>
        <Icon name={icon} />
        <span className="org-chat-room-name t-clip" title={name}>{name}</span>
        <small className="t-clip">{kind}</small>
        <span className="activity-count">{count}</span>
      </button>
    </li>
  );
  return (
    <ul className="org-chat-rooms" aria-label="Rooms">
      {row(EVERYTHING, "All rooms", "Everything said", "layers", total)}
      {rooms.map((room) => row(room.id, room.name, KIND[room.kind][0], KIND[room.kind][1], room.count))}
    </ul>
  );
}

export function OrgChat({ society, team }: { society: Society; team: Team }): React.JSX.Element {
  const [shows, setShows] = useTalkShows(society.id);
  const [chosen, setChosen] = React.useState(EVERYTHING);
  React.useEffect(() => setChosen(EVERYTHING), [team.id]);
  const { rooms, messages } = useOrgChat(society, team);
  const room = rooms.find((r) => r.id === chosen);
  const shown = (room ? messages.filter((m) => m.room === room.id) : messages).slice(-SHOWN);
  const names = new Map(rooms.map((r) => [r.id, r.name]));
  const body = React.useRef<HTMLDivElement | null>(null), pinned = React.useRef(true);
  // The stream keeps to its newest message while the reader stays at the bottom, and holds still once they scroll up.
  React.useLayoutEffect(() => {
    const scroller = body.current?.closest<HTMLElement>("[data-scroll]");
    if (scroller && pinned.current) scroller.scrollTop = scroller.scrollHeight;
  });
  React.useEffect(() => {
    const scroller = body.current?.closest<HTMLElement>("[data-scroll]");
    if (!scroller) return;
    const onScroll = (): void => { pinned.current = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 24; };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, []);
  const past = replayTick(society.id) !== undefined;
  const head = (
    <div className="org-chat-head">
      <div className="org-chat-shows">
        <span className="t-caption">Show talk in</span>
        <Segmented label="Show talk in" value={shows} options={TALK_SHOWS.map(({ value, label }) => ({ id: value, label }))} onChange={setShows} />
      </div>
      <NoModel society={society} />
      <RoomList rooms={rooms} total={messages.length} chosen={room ? room.id : EVERYTHING} choose={setChosen} />
      {past && <p className="org-chat-note" role="status">Showing messages up to the moment the timeline shows.</p>}
    </div>
  );
  return (
    <PanelBody label="Chat" head={head}>
      <div ref={body} className="org-chat" data-org-chat={team.id} data-talk-shows={shows} data-chat-count={shown.length}>
        {shows === "bubbles"
          ? <Empty icon="sentiment">Talk shows in speech bubbles over the world. Choose Chat or Both to read it here.</Empty>
          : room?.kind === "declared"
            ? <Empty icon="org">This room is set up for the exported organization. A run in this browser does not post here.</Empty>
            : shown.length
              ? <ol className="mind-messages org-chat-stream" aria-label={(room?.name ?? "All rooms") + " messages"} aria-live="polite">
                {shown.map((message) => <Message key={message.id} society={society} message={message} room={room ? undefined : names.get(message.room)} />)}
              </ol>
              : <Empty icon="relation">Nothing said here yet. Play the session: what {team.name}'s people say and post shows here as it happens.</Empty>}
      </div>
    </PanelBody>
  );
}
