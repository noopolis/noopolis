// A place's chat window, docked over the world's right side: everything said in the group's Moltnet rooms (each place
// where its people talk aloud, the networks it reaches and its members' direct messages), in order, newest at the
// bottom, at the moment the timeline shows. It keeps to the newest message while the reader stays at the bottom and
// holds still once they scroll up, with a way back. While it is open the world shows who speaks, not what they say.
import * as React from "react";
import { orgChat, speakerColor, type ChatMessage, type ChatRoomKind, type OrgChatRoom, type Society } from "@noopolis/model";
import type { IconName } from "@noopolis/ui";
import { Action, ChipButton, Empty, Icon, Panel, PanelHeader } from "@noopolis/ui/react";
import { Avatar, chatMessages, onChat, onReplayTick, quietTalkers, replayTick, useConfiguredModels } from "../shared/index.ts";
import { chatRows } from "./chat-rows.ts";

const KIND: Record<ChatRoomKind, [string, IconName]> = {
  place: ["Said aloud", "people"], network: ["Network", "globe"], direct: ["Direct messages", "phone"], declared: ["Set up for export", "org"],
};
// How near the bottom (in pixels) still counts as reading the newest message.
const BOTTOM_PX = 24;

export interface ChatWindowProps { society: Society; teamId: string }

/** The group's rooms and messages, redrawn at most once a frame however busy its rooms are. */
function useChat(society: Society, teamId: string): ReturnType<typeof orgChat> {
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    let frame = 0;
    const redraw = (): void => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; setVersion((n) => n + 1); }); };
    const offChat = onChat((projectId) => { if (projectId === society.id) redraw(); });
    const offTick = onReplayTick(redraw);
    return () => { offChat(); offTick(); cancelAnimationFrame(frame); };
  }, [society.id]);
  return React.useMemo(() => orgChat(society, teamId, chatMessages(society.id)), [society, teamId, version]);
}

const follow = (id: string, name: string): void => {
  // Following the same person again would stop it: a name clicked twice keeps them followed.
  if (document.querySelector<HTMLElement>(".orbit-pane")?.dataset["following"] === id) return;
  window.dispatchEvent(new CustomEvent("noopolis:follow-agent", { detail: { id, name } }));
};

/** One message, its speaker's name and face ringed in their speaker colour, the one their name tag and speaking dot
 * light up in over the world (city-talk-marks.ts). */
export function ChatLine({ society, message }: { society: Society; message: ChatMessage }): React.JSX.Element {
  const person = society.people.find((p) => p.id === message.agent);
  const name = person?.name ?? message.agent;
  const speaker = speakerColor(society, message.agent);
  return (
    <li className="chat-message" data-chat-message={message.id} data-chat-agent={message.agent} data-speaker={speaker}>
      {person ? <Avatar society={society} agent={person} /> : <span className="avatar insp-initial">{name.slice(0, 1).toUpperCase()}</span>}
      <div className="chat-message-body">
        <div className="chat-message-head">
          <button type="button" className="chat-message-name t-clip" title={"Follow " + name + " in the world"} onClick={() => follow(message.agent, name)}>{name}</button>
          {message.spot && <small className="t-clip">{message.spot}</small>}
          {message.time && <time>{message.time}</time>}
        </div>
        <p>{message.text}</p>
      </div>
    </li>
  );
}

function RoomHeading({ room }: { room: OrgChatRoom | undefined }): React.JSX.Element {
  const [kind, icon] = KIND[room?.kind ?? "place"];
  return <li className="chat-room-heading" aria-hidden="true"><Icon name={icon} /><span className="t-clip">{room?.name ?? "Elsewhere"}</span><small>{kind}</small></li>;
}

/** Said plainly when people here have a voice but no chat model is set up, so nobody talks, with the way to set one up. */
function NoModel({ society }: { society: Society }): React.JSX.Element | null {
  useConfiguredModels();
  const quiet = quietTalkers(society);
  if (!quiet.length) return null;
  return (
    <div className="chat-no-model" role="status" data-chat-no-model={quiet.length}>
      <p><Icon name="alert" /><span>No chat model is set up, so {quiet.length === 1 ? quiet[0]?.name + " stays" : "the " + quiet.length + " people with a voice stay"} quiet.</span></p>
      <Action action="app-settings" id="providers" label="Set up a model" className="button ink" />
    </div>
  );
}

/** Keeps the list at its newest message (`newest`, its id) while the reader is at the bottom; returns whether they are,
 * the newest message they saw there, and the way back down. */
function useFollowBottom(scroller: React.RefObject<HTMLDivElement | null>, newest: number): { pinned: boolean; seen: number; jump: () => void } {
  const [pinned, setPinned] = React.useState(true);
  const seen = React.useRef(newest);
  React.useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !pinned) return;
    el.scrollTop = el.scrollHeight;
    seen.current = newest;
  });
  React.useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onScroll = (): void => setPinned(el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_PX);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [scroller]);
  const jump = (): void => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
    setPinned(true);
  };
  return { pinned, seen: seen.current, jump };
}

export function ChatWindow({ society, teamId }: ChatWindowProps): React.JSX.Element | null {
  const team = society.teams.find((t) => t.id === teamId);
  const [chosen, setChosen] = React.useState("");
  React.useEffect(() => setChosen(""), [teamId]);
  const { rooms, messages } = useChat(society, teamId);
  const room = rooms.find((r) => r.id === chosen);
  const rows = chatRows(messages, room?.id);
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const scroller = React.useRef<HTMLDivElement | null>(null);
  const shown = rows.flatMap((row) => (row.kind === "message" ? [row.message.id] : []));
  const shownCount = shown.length;
  const { pinned, seen, jump } = useFollowBottom(scroller, shown.at(-1) ?? 0);
  const unseen = pinned ? 0 : shown.filter((id) => id > seen).length;
  if (!team) return null;
  const past = replayTick(society.id) !== undefined;
  const talking = rooms.filter((r) => r.kind !== "declared" && r.count > 0);
  return (
    <Panel className="chat-window" aria-label={team.name + " chat"} data-chat-window={team.id} data-chat-count={shownCount}>
      <PanelHeader title={team.name} subtitle={"Chat · " + (shownCount === 1 ? "1 message" : shownCount + " messages")} icon="chat">
        <Action action="close-chat" icon="x" label="Close chat" only />
      </PanelHeader>
      <div className="chat-window-head">
        <NoModel society={society} />
        {talking.length > 1 && (
          <div className="chat-window-rooms" role="group" aria-label="Rooms">
            <ChipButton selected={!room} aria-pressed={!room} onClick={() => setChosen("")}>All rooms</ChipButton>
            {talking.map((r) => (
              <ChipButton key={r.id} selected={room?.id === r.id} aria-pressed={room?.id === r.id} data-chat-room-id={r.id} title={KIND[r.kind][0]}
                onClick={() => setChosen(r.id)}>{r.name}<span className="chat-window-count">{r.count}</span></ChipButton>
            ))}
          </div>
        )}
        {past && <p className="chat-window-note" role="status">Showing messages up to the moment the timeline shows.</p>}
      </div>
      <div className="chat-window-scroll" ref={scroller}>
        {rows.length
          ? <ol className="chat-window-list" aria-label={(room?.name ?? "All rooms") + " messages"} aria-live="polite">
            {rows.map((row) => row.kind === "room"
              ? <RoomHeading key={row.key} room={byId.get(row.room)} />
              : <ChatLine key={row.key} society={society} message={row.message} />)}
          </ol>
          : <Empty icon="chat">Nothing said here yet. Play the session: what {team.name}'s people say and post shows here as it happens.</Empty>}
      </div>
      {!pinned && (
        <button type="button" className="chat-window-latest" onClick={jump}>
          <Icon name="down" /><span>{unseen ? (unseen === 1 ? "1 new message" : unseen + " new messages") : "Jump to latest"}</span>
        </button>
      )}
    </Panel>
  );
}
