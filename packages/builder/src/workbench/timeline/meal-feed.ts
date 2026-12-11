// Home meals in the Feed: when a household's breakfast or dinner starts (home-meals.ts), the people at home then sit
// down together in the kitchen, whatever body they run on. A household with nobody home says nothing.
import * as React from "react";
import { householdMeals, type HouseholdMeals, type Society } from "@noopolis/model";
import type { SessionInput } from "../../simulation/live/index.ts";
import { createMentionResolver, feedText, type FeedPart } from "../shared/index.ts";
import { joined } from "./civic-feed.ts";
import type { FrameReply, LogLine } from "./live-log.ts";

interface FrameAgent { id: string; place?: string | undefined; moving?: boolean | undefined }

/** Remembers the last minute seen and answers each frame's meal lines: every meal that started since. */
export function createMealFeed() {
  let last: number | null = null, design: Society | null = null, meals = new Map<string, HouseholdMeals>();
  return function lines(project: Society, agents: readonly FrameAgent[], absoluteMinute: number, tick: number, time: string | undefined): LogLine[] {
    if (design !== project) { design = project; meals = householdMeals(project); }
    const from = last;
    last = absoluteMinute;
    // The first frame, or a jump back, starts the count again.
    if (from === null || absoluteMinute < from || absoluteMinute - from > 720) return [];
    const resolver = createMentionResolver(project), out: FeedPart[][] = [];
    for (const [home, { breakfast, dinner }] of meals) {
      for (const meal of [breakfast, dinner]) {
        const day = Math.floor(absoluteMinute / 1440) * 1440, starts = [day + meal.start, day - 1440 + meal.start];
        if (!starts.some((start) => start > from && start <= absoluteMinute)) continue;
        const atHome = agents.filter((agent) => !agent.moving && agent.place?.split("/")[0] === home);
        if (!atHome.length) continue;
        const names = atHome.map((agent) => resolver.resolveActor(agent.id) ?? agent.id);
        out.push([...joined(names), atHome.length === 1 ? " has " + meal.kind : " have " + meal.kind + " together", " in the kitchen at home (",
          resolver.resolvePlace(home) ?? home, ")."]);
      }
    }
    return out.map((parts) => ({ tick, time, text: feedText(parts), parts }));
  };
}

/** The live session's meal lines for each frame, counted from the session's opening minute. */
export function useMealFeed(): (design: Society, data: FrameReply, input: SessionInput, time: string | undefined) => LogLine[] {
  const feed = React.useRef(createMealFeed());
  return (design, data, input, time) => {
    const perTick = input.minutesPerTick ?? 1 / 60, minute = input.settings.startMinute + data.frame.tick * perTick;
    return feed.current(design, data.frame.agents, minute, data.frame.tick, time);
  };
}
