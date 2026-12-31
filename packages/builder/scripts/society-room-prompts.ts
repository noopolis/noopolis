import { RECENT } from "./society-recap-history.ts";
import type { WakeParts } from "@noopolis/model";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import type { SocietyModule } from "./society-payload.ts";
import { homeRoomExits, homeRoomPropTargets, walkingSecondsLeft } from "./society-home-rooms.ts";
import { decisionSituation } from "./society-continuity.ts";
import { REACTION } from "./society-turn-evidence.ts";
import { withClockWait } from "./society-wait-clock.ts";
import type { World } from "./society-world.ts";

interface WakeAnchor { place: string; day: number; access: string; exits: boolean; reach: boolean; rules: boolean; people: string; holding: string; things: string; health: string; count: number }

/** The decoder knows the options even when the last observation just
 * contains a conversation. Show physical choices from this room in the
 * prompt as well. Only list pairs offered by both the room and the tool.
 * Keep contacts, balances, distant belongings and durations out of this hint. */
function householdChoices(world: World, id: string) {
  const zone = world.zoneOf(id);
  if (!zone || zone === "outside" || world.sleeping(id) || walkingSecondsLeft(world, id) > 0 || world.onLine(id)) return "";
  const targets = world.targets(id);
  const rooms = homeRoomExits("home", zone).filter(r => targets.fields["go.to"]?.includes(r));
  const uses = Object.entries(homeRoomPropTargets(zone, world.propContext(id))).flatMap(([thing, actions]) => {
    const allowed = targets.dependent?.["use.action"]?.options[thing];
    const here = actions.filter(a => allowed?.includes(a));
    return here.length && targets.fields["use.thing"]?.includes(thing) ? [thing + " → " + here.join(" / ")] : [];
  });
  const items = targets.fields["take.item"]?.filter(item => item !== "none").slice(0, 5) ?? [];
  const choices = [uses.length ? "use (thing → action) " + uses.join(" · ") : "",
    rooms.length ? "go → " + rooms.join(" / ") : "", items.length ? "take → " + items.join(" / ") : ""].filter(Boolean);
  return choices.length ? "Actions here include " + choices.join(". ") + "." : "";
}

/** A delta is useful only if the same room description is still in the request.
 * Movement, changed access, and failed attempts also require a fresh look. */
export function roomPrompts(world: World, view: WorldView, mind: SocietyModule) {
  const anchors = new Map<string, WakeAnchor>();
  const formatPrompt = (spec: AgentMindSpec, parts: WakeParts, healthText: string, compact: boolean | { anchorEvery: number; structured?: boolean }): string => {
    if (!compact) return mind.formatWorldWake(parts);
    const currentPlace = world.placeOf(spec.id);
    const basePlace = view.where(spec.id).place ?? (view.where(spec.id).moving ? "moving:" + (view.where(spec.id).to ?? "") : "outside");
    const place = basePlace + "/" + (world.zoneOf(spec.id) ?? world.of(spec.id).spot ?? "");
    const day = view.day ?? 0;
    const staffHere = Boolean(currentPlace && world.isStaff(spec.id, currentPlace));
    const people = parts.people.join(", ");
    const holding = parts.holding
      .map((item) => item.replace(/^phone \(check balance or transfer \{amount\} to \{person\} or pay off card \{amount\}\)$/, "phone (check balance / transfer {amount} to {person})"))
      .join(", ");
    const things = parts.things
      .filter((item) => !(staffHere && /^checkout till:\s*buy /i.test(item)))
      .map((item) => (/^wardrobe:\s*wear /i.test(item) ? "wardrobe: wear/take off coat, sweater, raincoat, hat, umbrella" : item))
      .join(", ");
    const refresh = compact === true ? 6 : compact.anchorEvery;
    const access = JSON.stringify([world.of(spec.id).spot, parts.rules, parts.reach, parts.exits]);
    const prev = anchors.get(spec.id);
    const full = !prev || prev.place !== place || prev.day !== day || prev.access !== access || prev.count >= refresh;
    anchors.set(spec.id, { place, day, access, people, holding, things, health: healthText,
      exits: !!parts.exits.length, reach: !!parts.reach.length, rules: !!parts.rules.length, count: full ? 1 : prev.count + 1 });
    // What the person just settled on closes the wake, so it is never lost inside a crowded "New:" line.
    const isStance = (line: string): boolean => line.startsWith("Privately settled") || line.startsWith(REACTION);
    const stanceLines = parts.news.filter(isStance), otherNews = parts.news.filter((line) => !isStance(line));
    if (full) {
      // Keep a direct result following the recap out of history deduplication.
      const news = otherNews.map((line, i) => (i ? otherNews[i - 1]?.startsWith(RECENT) ? "\n" : " " : "") + line).join("");
      return [
        parts.time + ". " + parts.where,
        parts.rules.length ? "Rules: " + parts.rules.join(" ") : prev?.rules ? "Rules: none listed." : "",
        people ? "People: " + people + "." : prev?.people ? "People: none." : "",
        things ? "Things: " + things + "." : prev?.things ? "Things: none." : "",
        holding ? "Holding: " + holding + "." : prev?.holding ? "Holding: none." : "",
        parts.reach.length ? "Reach: " + parts.reach.join(", ") + "." : prev?.reach ? "Reach: none listed." : "",
        news ? "New: " + news : "",
        parts.exits.length ? "Exits: " + parts.exits.join(", ") + "." : prev?.exits ? "Exits: none listed." : "",
        ...stanceLines,
      ].filter(Boolean).join("\n");
    }
    const delta = [
      view.time + ".",
      people !== prev.people ? "People: " + (people || "none") + "." : "",
      holding !== prev.holding ? "Holding: " + (holding || "none") + "." : "",
      things !== prev.things ? "Things: " + (things || "none available") + "." : "",
      healthText && healthText !== prev.health ? "Health: " + healthText : "",
      ...otherNews,
    ].filter(Boolean);
    if (delta.length === 1 && !stanceLines.length) delta.push("Quiet here.");
    return [...delta, ...stanceLines].join("\n");
  };

  const formatDeltaWake = (...params: Parameters<typeof formatPrompt>) => {
    const prompt = withClockWait(world.of(params[0].id), formatPrompt(...params), world.seconds());
    const mode = params[3];
    if (typeof mode !== "object" || !mode.structured) return prompt;
    return [prompt, householdChoices(world, params[0].id), decisionSituation(world, params[0])].filter(Boolean).join("\n");
  };
  return { formatDeltaWake, forget: (id: string) => anchors.delete(id), reset: () => anchors.clear() };
}
