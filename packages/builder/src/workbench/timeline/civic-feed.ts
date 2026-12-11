// Rules in the Feed, in plain words with plain names: a rule added, changed or removed while the city plays, and
// the moments a rule starts or stops holding, with the people it moves. Also the session to compile: named with the
// day while a rule depends on the weekday, and after a rule edited while it plays, with the rulebook it replaced
// holding until the next tick, so the session that takes over replays the day as it went and follows the edit from
// that tick on.
import * as React from "react";
import { civicMoment, civicRoles, civicView, homeOf, ruleSentence, type CivicRule, type RuleEpoch, type Society } from "@noopolis/model";
import { afterCivicEdit, onCivicDay, type SessionInput } from "../../simulation/live/index.ts";
import { createMentionResolver, feedText, type FeedPart } from "../shared/index.ts";
import type { FrameReply, LogLine } from "./live-log.ts";

interface FrameAgent { id: string; place?: string | undefined }
const placeOf = (agent: FrameAgent | undefined): string | undefined => agent?.place?.split("/")[0];

/** Names joined as parts: "Marco Bakker, Pieter de Vries and 3 others". */
export function joined(names: readonly FeedPart[], shown = 4): FeedPart[] {
  const out: FeedPart[] = [];
  const listed = names.slice(0, shown), rest = names.length - listed.length;
  listed.forEach((name, index) => {
    if (index) out.push(index === listed.length - 1 && !rest ? " and " : ", ");
    out.push(name);
  });
  if (rest) out.push(" and " + rest + " other" + (rest === 1 ? "" : "s"));
  return out;
}

/**
 * Remembers the rulebook and what held on the last frame, and answers each frame's Feed lines: rule changes since
 * the last frame, then rules that started or stopped holding, with who heads home or leaves.
 */
export function createCivicFeed() {
  // Copies, since the design is edited in place while it plays.
  let versions: Map<string, { title: string; version: number }> | null = null;
  let holding = new Set<string>();
  return function lines(project: Society, agents: readonly FrameAgent[], absoluteMinute: number, tick: number, time: string | undefined): LogLine[] {
    const rules = project.civics?.rulebook.rules ?? [];
    const roles = civicRoles(project), resolver = createMentionResolver(project);
    const out: FeedPart[][] = [];
    const sentence = (rule: CivicRule) => ruleSentence(rule, roles);
    if (versions) {
      for (const rule of rules) {
        const old = versions.get(rule.id);
        if (!old) out.push(["New rule: " + rule.title + " (version " + rule.version + "). " + sentence(rule)]);
        else if (old.version !== rule.version) out.push(["Rule changed: " + rule.title + " is now version " + rule.version + ". " + sentence(rule)]);
      }
      for (const [id, old] of versions) if (!rules.some((rule) => rule.id === id)) out.push(["Rule removed: " + old.title + "."]);
    }
    versions = new Map(rules.map((rule) => [rule.id, { title: rule.title, version: rule.version }]));
    const view = civicView(project, civicMoment(absoluteMinute), sentence);
    const where = new Map(agents.map((agent) => [agent.id, placeOf(agent)]));
    const now = new Set(rules.filter((rule) => rule.effect && (rule.effect.kind === "home" ? Object.values(view.home).includes(rule.title)
      : view.closed[rule.effect.place] === rule.title)).map((rule) => rule.id));
    const name = (id: string): FeedPart => resolver.resolveActor(id) ?? id;
    for (const rule of rules) {
      const effect = rule.effect;
      if (!effect || now.has(rule.id) === holding.has(rule.id)) continue;
      if (!now.has(rule.id)) {
        out.push([effect.kind === "home" ? rule.title + " ended." : "", ...(effect.kind === "closed" ? [resolver.resolvePlace(effect.place) ?? effect.place, " opens again."] : [])]
          .filter((part) => part !== ""));
        continue;
      }
      if (effect.kind === "home") {
        // Only people with a home to go to, who are somewhere else in this frame.
        const away = project.people.filter((person) => {
          const home = homeOf(project, person);
          return home !== undefined && view.home[person.id] === rule.title && where.has(person.id) && where.get(person.id) !== home;
        });
        out.push(away.length ? [rule.title + " began: ", ...joined(away.map((person) => name(person.id))), " head" + (away.length === 1 ? "s" : "") + " home."]
          : [rule.title + " began: everyone it applies to is home."]);
      } else {
        const inside = project.people.filter((person) => where.get(person.id) === effect.place && homeOf(project, person) !== effect.place);
        const place = resolver.resolvePlace(effect.place) ?? effect.place;
        out.push(inside.length ? [place, " closed (" + rule.title + "): ", ...joined(inside.map((person) => name(person.id))), " leave" + (inside.length === 1 ? "s" : "") + "."]
          : [place, " closed (" + rule.title + ")."]);
      }
    }
    holding = now;
    return out.map((parts) => ({ tick, time, text: feedText(parts), parts }));
  };
}

/** The live session's civic side: the project to compile and each frame's Feed lines about the rules. */
export function useCivicSession(project: Society): { world: Society; civicLines(design: Society, data: FrameReply, input: SessionInput, time: string | undefined): LogLine[] } {
  const [day, setDay] = React.useState(0), [restarts, setRestarts] = React.useState(0);
  const feed = React.useRef(createCivicFeed());
  // The run minute of the next tick and of the session's opening, from the last frame; null before the first.
  const clock = React.useRef<{ next: number; start: number } | null>(null);
  const seen = React.useRef<{ key: string; rules: readonly CivicRule[] } | null>(null), epochs = React.useRef<RuleEpoch[]>([]);
  const world = React.useMemo(() => {
    const rules = project.civics?.rulebook.rules ?? [], key = JSON.stringify(rules);
    if (seen.current && seen.current.key !== key && clock.current) {
      const until = clock.current.next;
      epochs.current = [...epochs.current.filter((epoch) => epoch.until < until), { until, rules: seen.current.rules }];
    }
    seen.current = { key, rules };
    const dayStart = (clock.current?.start ?? 0) + day * 1440;
    epochs.current = epochs.current.filter((epoch) => epoch.until > dayStart);
    const edited = epochs.current.reduce((design, epoch) => afterCivicEdit(design, epoch.rules, epoch.until), project);
    return onCivicDay(edited, day, dayStart);
  }, [project, day, restarts]);
  const civicLines = (design: Society, data: FrameReply, input: SessionInput, time: string | undefined): LogLine[] => {
    const perTick = input.minutesPerTick ?? 1 / 60, played = data.frame.tick * perTick, start = input.settings.startMinute;
    clock.current = { next: start + played + perTick, start };
    // A session's routine day runs from its opening minute: the day it compiles for turns there.
    setDay(Math.floor(played / 1440));
    if (data.frame.tick === 0) {
      feed.current = createCivicFeed();
      // A session played from the start follows the rulebook as it now stands.
      if (epochs.current.length) { epochs.current = []; setRestarts((n) => n + 1); }
    }
    return feed.current(design, data.frame.agents, start + played, data.frame.tick, time);
  };
  return { world, civicLines };
}
