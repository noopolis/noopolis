// Only the scheduled routine seats people for a meal. Autonomous diners
// report what they do through their actions, even in a mixed household.
import * as React from "react";
import { householdMeals, type HouseholdMeals, type Society } from "@noopolis/model";
import { isMindControlled } from "../../worlds/contract/index.ts";
import type { SessionInput } from "../../simulation/live/index.ts";
import { createMentionResolver, feedText, type FeedPart } from "../shared/index.ts";
import { joined } from "./civic-feed-parts.ts";
import type { FrameReply, LogLine } from "./live-log.ts";

interface FrameAgent { id: string; place?: string | undefined; moving?: boolean | undefined }

/** Answers each frame's meal lines: each meal on now that the Feed has not told yet, once, whether the session played
 *  into it or jumped there. */
export function createMealFeed() {
  let last: number | null = null, design: Society | null = null, meals = new Map<string, HouseholdMeals>();
  const told = new Set<string>();
  return function lines(project: Society, agents: readonly FrameAgent[], absoluteMinute: number, tick: number, time: string | undefined): LogLine[] {
    if (design !== project) { design = project; meals = householdMeals(project); }
    // A jump back tells the meals again.
    if (last !== null && absoluteMinute < last) told.clear();
    last = absoluteMinute;
    const resolver = createMentionResolver(project), out: FeedPart[][] = [];
    const day = Math.floor(absoluteMinute / 1440), minute = absoluteMinute - day * 1440;
    for (const [home, { breakfast, dinner }] of meals) {
      for (const meal of [breakfast, dinner]) {
        const key = day + "/" + home + "/" + meal.kind;
        if (minute < meal.start || minute >= meal.end || told.has(key)) continue;
        const atHome = agents.filter((agent) => !agent.moving && !isMindControlled(agent.id) && agent.place?.split("/")[0] === home);
        if (!atHome.length) continue;
        told.add(key);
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
