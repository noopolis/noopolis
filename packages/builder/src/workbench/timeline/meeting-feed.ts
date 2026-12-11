// Group meetings in the Feed and over the world: when a group's weekly meeting begins, who it calls; each member as
// they arrive; and when it ends, how many came. Members get a note over their heads as they set off and arrive.
import { civicMoment, meetingsNow, type Society } from "@noopolis/model";
import { createMentionResolver, feedText, noteInWorld, type FeedPart } from "../shared/index.ts";
import type { LogLine } from "./live-log.ts";
import { joined, placeOf, type FrameAgent } from "./civic-feed-parts.ts";

/** Remembers which meetings held on the last frame and who has come to each, and answers each frame's lines. */
export function createMeetingFeed() {
  let holding = new Map<string, { came: Set<string>; members: number; place: string; name: string }>();
  return function lines(project: Society, agents: readonly FrameAgent[], absoluteMinute: number, tick: number, time: string | undefined): LogLine[] {
    const resolver = createMentionResolver(project), out: FeedPart[][] = [];
    const where = new Map(agents.map((agent) => [agent.id, placeOf(agent)]));
    const name = (id: string): FeedPart => resolver.resolveActor(id) ?? id;
    const now = meetingsNow(project, civicMoment(absoluteMinute)), next = new Map<string, { came: Set<string>; members: number; place: string; name: string }>();
    for (const { team, meets, members, until } of now) {
      const place = resolver.resolvePlace(meets.place) ?? meets.place;
      const here = members.filter((person) => where.get(person.id) === meets.place);
      const seen = holding.get(team.id);
      const came = new Set(seen?.came ?? []);
      if (!seen) {
        out.push([team.name + " meets at ", place, " until " + until + ": ", ...joined(members.map((person) => name(person.id))), "."]);
        for (const person of members) noteInWorld(person.id, (where.get(person.id) === meets.place ? "At " : "Off to ") + team.name);
      }
      for (const person of here) {
        if (came.has(person.id)) continue;
        came.add(person.id);
        if (!seen) continue;
        out.push([name(person.id), " arrives for " + team.name + " at ", place, "."]);
        noteInWorld(person.id, "At " + team.name);
      }
      next.set(team.id, { came, members: members.length, place: meets.place, name: team.name });
    }
    for (const [id, ended] of holding) if (!next.has(id))
      out.push([ended.name + " ended at ", resolver.resolvePlace(ended.place) ?? ended.place, ": " + ended.came.size + " of " + ended.members + " came."]);
    holding = next;
    return out.map((parts) => ({ tick, time, text: feedText(parts), parts }));
  };
}
