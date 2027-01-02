// An agent's Phone tab: their Moltnet, the network everything in the world runs on. Screen mirrors the phone as it is
// now (the same state the phone in their hand is painted from); Chats, Agora and Profile browse it. It shows the moment
// the timeline shows, so a paused world or a replay reads that tick's phone. Loaded only when the tab opens.
import * as React from "react";
import { AGORA, type Person, type Society } from "@noopolis/model";
import { Chip, Note, PanelBody, SegmentedTabs, type TabOption } from "@noopolis/ui/react";
import { MoltnetChats } from "./MoltnetChats.tsx";
import { MoltnetAgora, MoltnetProfile } from "./MoltnetAgora.tsx";
import { clock, MoltnetMark } from "./moltnet-parts.tsx";
import { phoneLine, PhoneMirror } from "./PhoneMirror.tsx";
import { usePhoneNow } from "./phone-now.ts";

type Section = "screen" | "chats" | "agora" | "profile";
const SECTIONS: readonly TabOption[] = [
  { value: "screen", label: "Screen" }, { value: "chats", label: "Chats" }, { value: "agora", label: AGORA }, { value: "profile", label: "Profile" },
];
const isSection = (value: string): value is Section => SECTIONS.some((s) => s.value === value);

export function PhoneTab({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const now = usePhoneNow(society, person);
  const [section, setSection] = React.useState<Section>("screen");
  const [room, setRoom] = React.useState<string | null>(null);
  React.useEffect(() => { setRoom(null); setSection("screen"); }, [person.id]);
  const head = (
    <>
      <div className="phone-now" data-hold={now.inboxOnly ? "unknown" : now.screen.hold} data-replaying={now.replaying || undefined}>
        <MoltnetMark />
        <span className="t-clip">{phoneLine(now)}</span>
        <Chip tone={now.replaying ? "gold" : "neutral"}>{now.replaying ? "Replay " : ""}{clock(now.minute)}</Chip>
      </div>
      <SegmentedTabs value={section} onChange={(next) => { if (isSection(next)) setSection(next); }} options={SECTIONS} label="Phone sections" />
    </>
  );
  return (
    <PanelBody label="Phone" head={head}>
      <div className="agent-phone" data-section={section} data-run={now.inbox.messages.filter((m) => m.source === "run").length}
        data-run-posts={now.inbox.agora.filter((p) => p.source === "run").length}>
        {section === "screen" && (
          <>
            <PhoneMirror society={society} person={person} now={now} />
            {!now.inboxOnly && now.screen.room && now.screen.view !== "call" && (
              <button type="button" className="moltnet-open" onClick={() => { setRoom(now.screen.room ?? null); setSection("chats"); }}>Open this chat</button>
            )}
            {!now.live && <Note>Press Play in the world dock to watch the phone live. Until then it shows the start of the day.</Note>}
          </>
        )}
        {section === "chats" && <MoltnetChats s={society} inbox={now.inbox} self={person.id} open={room} onOpen={setRoom} />}
        {section === "agora" && <MoltnetAgora s={society} inbox={now.inbox} minute={now.minute} />}
        {section === "profile" && <MoltnetProfile s={society} person={person} inbox={now.inbox} />}
      </div>
    </PanelBody>
  );
}
