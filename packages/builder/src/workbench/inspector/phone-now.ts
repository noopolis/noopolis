// The Phone tab's state: what a person's phone shows at the moment the profile shows (the last live frame, or the
// replay's tick) and everything on their Moltnet then. The screen comes from the same reading the street view draws
// the phone in a hand with (phone-screen.ts); the messages are their seeded day plus the run's own, cut at the tick.
import * as React from "react";
import { phoneInbox, runMessages, type ChatMessage, type MoltnetInbox, type Person, type Society } from "@noopolis/model";
import { phoneActivity, phoneScreen, type PhoneScreen } from "../../worlds/contract/index.ts";
import { chatMessages, onChat, onLiveFrame, onReplayTick } from "../shared/index.ts";
import { povMoment, subscribeAgentPov } from "./agent-pov.ts";

export interface PhoneNow { live: boolean; replaying: boolean; tick: number; minute: number; screen: PhoneScreen; inbox: MoltnetInbox }
type Moment = ReturnType<typeof povMoment>;

/** The phone at `moment`, given the run's messages up to it. */
export function phoneNow(s: Society, person: Person, moment: Moment, chat: readonly ChatMessage[]): PhoneNow {
  const where = moment.agent, still = where?.place !== undefined && !where.offstage;
  const activity = moment.live && still ? phoneActivity(s, person.id, where.place?.split("/")[0], moment.minute) : undefined;
  return { live: moment.live, replaying: moment.replaying, tick: moment.tick, minute: moment.minute,
    screen: phoneScreen(s, person, activity, moment.minute), inbox: phoneInbox(s, person, moment.minute, runMessages(chat)) };
}

/** The phone now, worked out again on each live frame, replay step and run message, only while the tab is open. */
export function usePhoneNow(s: Society, person: Person): PhoneNow {
  const [, setVersion] = React.useState(0);
  React.useEffect(() => {
    const bump = (): void => setVersion((n) => n + 1), mine = (id: string): void => { if (id === s.id) bump(); };
    const off = [subscribeAgentPov(bump), onLiveFrame(mine), onReplayTick(bump), onChat(mine)];
    return () => { for (const stop of off) stop(); };
  }, [s.id]);
  return phoneNow(s, person, povMoment(s, person.id), chatMessages(s.id));
}
