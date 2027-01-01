// What the city's rulebook and a place's hours ask of one person now.
import { closedHours, type AgentMindSpec, type MindPlace, type WorldView } from "./society-bodies.ts";

export function cityRulebook(view: WorldView, specs: ReadonlyMap<string, AgentMindSpec>, places: ReadonlyMap<string, MindPlace & { setup: { staff: readonly string[] } }>) {
  /** Why the rulebook keeps an agent from a place now, or nothing: home is always open to its own people. */
  const refusal = (id: string, place: string): string | undefined => {
    const home = specs.get(id)?.home;
    if (place === home) return undefined;
    const keep = view.civic?.home[id], shut = view.civic?.closed[place];
    if (keep) return "The rule " + keep + " keeps you home now. Go to " + (places.get(home ?? "")?.name ?? "your home") + ".";
    if (shut) return (places.get(place)?.name ?? place) + " is closed now by the rule " + shut + ".";
    // Opening hours hold for visitors; the people who work there come and go.
    const there = places.get(place.split("/")[0] ?? place), hours = there && !there.setup.staff.includes(id) ? closedHours(there, view.minute) : undefined;
    return hours ? (there?.name ?? place) + " is " + hours + "." : undefined;
  };
  /** The city's rules for the wake: each one in force, then what they ask of this agent now, or its group's meeting. */
  const cityRules = (id: string, here: string | undefined): string => {
    const civic = view.civic, meet = civic?.meet?.[id];
    const now = civic?.home[id] ? "You must be home now (" + civic.home[id] + ")." : (here && refusal(id, here))
      || (meet && (here === meet.place ? "You are at your group's meeting: " : "Your group meets now: ") + meet.text + ".");
    if (!civic?.rules.length) return now ? "Now: " + now : "";
    return "City rules: " + civic.rules.join(" ") + (now ? " Now: " + now : "");
  };
  return { refusal, cityRules };
}
