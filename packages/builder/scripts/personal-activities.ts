import { nextVisit } from "./society-continuity.ts";
import { deriveCognitiveStyle } from "./society-psyche.ts";
import { deriveHabitProfile } from "./society-sleep.ts";
import type { World } from "./society-world.ts";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import type { Drive, Option, Needs } from "./personal-types.ts";

export const places: Record<string, [string, Drive][]> = {
  kitchen: [["meal", "hunger"], ["drink", "comfort"]], "living room": [["read", "curiosity"], ["laptop", "duty"], ["music", "duty"], ["sewing", "duty"]],
  bathroom: [["wash", "comfort"]], bedroom: [["rest", "tiredness"]],
};
export function activity(action: string, habit: string): [string, Drive, number] | undefined {
  switch (action) {
    case "eat": case "get snack": return ["eat", "hunger", action === "eat" ? 600 : 45];
    case "cook": return ["meal", "duty", 180];
    case "drink": return ["sip", "comfort", 7];
    case "pour cup": return ["pour", "comfort", 20];
    case "cut cardboard": return ["cut", "duty", 90];
    case "draw": case "sketch": return ["drawing", "duty", 180];
    case "check balance": return ["budget", "duty", 2];
    case "make coffee": case "make mate": case "make tea": return action === "make " + habit ? ["drink", "comfort", 75] : undefined;
    case "wash hands": case "brush teeth": case "wash face": return ["wash", "comfort", 30];
    case "take shower": return ["wash", "comfort", 300];
    case "read": case "watch": case "look outside": return [action, "curiosity", action === "look outside" ? 15 : 240];
    case "practice": case "play": return ["music", "duty", 300];
    case "sew mask": case "hem": return ["sewing", "duty", 180];
    case "use laptop": return ["laptop", "duty", 180];
    case "write": return ["writing", "duty", 180];
    case "write list": return ["shopping", "duty", 45];
    case "rest": case "lie down": return ["rest", "tiredness", 180];
    case "unpack groceries": return ["unpack", "duty", 90];
    default: return undefined;
  }
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
export function disposition(spec: AgentMindSpec, seed: string) {
  const { ocean } = deriveCognitiveStyle(spec, seed);
  const traits = spec.traits?.join(" ") ?? "";
  const outgoing = /outgoing|talkative|warm|friendly/i.test(traits) ? .18 : /quiet|shy|reserved/i.test(traits) ? -.18 : 0;
  return { sociability: clamp(ocean.extraversion + outgoing), diligence: ocean.conscientiousness, openness: ocean.openness,
    habit: deriveHabitProfile(spec, seed).beverage ?? "wash", tastes: {} as Record<string, number> };
}

export function travelOptions(world:World,view:WorldView,spec:AgentMindSpec,fields:ReturnType<World["targets"]>["fields"], ready = false) {
    const id=spec.id, now=world.seconds();
    const leg = nextVisit(world, spec, view);
    const destination = leg && world.places.get(leg.to)?.name;
    const due = leg && destination ? { goal: "visit/" + leg.to, seconds: (leg.at - view.minute) * 60 - now % 60 } : undefined;
    const ride = view.where(id).riding, ways: Option[] = [];
    if (!ride && leg && due && (ready || due.seconds <= 0) && destination && fields["go.to"]?.includes(destination)) {
      const way = (to: string, motive?: string) => ways.push({ verb: "go", params: { to }, goal: due.goal, drive: "duty", finish: true, ...(motive && { motive }) });
      way(destination);
      // The lines that lead there are public, and people know the quickest. Somebody who always rides takes their own kind.
      const usual = (name: string) => !!leg.by && name.toLowerCase().includes(leg.by.toLowerCase());
      const [line] = world.linesAt(id).flatMap(l => l.to?.[leg.to] ? [{ name: l.name, ticks: l.to[leg.to]!.ticks }] : [])
        .sort((a, b) => Number(usual(b.name)) - Number(usual(a.name)) || a.ticks - b.ticks);
      if (line) way(line.name, usual(line.name) ? "my usual way" : undefined);
    }
    return { destination,due,ride,ways };
}

export function wanted(goal:string,habit:string,needs:Needs,jobs:Map<string,string>,state:{
  drawing:boolean;cutting:boolean;inspected:boolean;kettle:string|undefined;carried:(label:RegExp)=>boolean;full:boolean;thirst:number|undefined;
}) {
  const {drawing,cutting,inspected,kettle,carried,full,thirst}=state;
  if (goal === "drawing") return drawing;
  if (goal === "cut") return cutting;
  if (goal === "drink") return !kettle && habit !== "milk";
  if (goal === "rest") return needs.tiredness > .45;
  if (goal === "eat") return needs.hunger > .3;
  if (goal === "budget") return !inspected && jobs.has(goal);
  if (goal === "pour") return kettle === "hot" && !full;
  if (goal === "sip") return kettle === "poured" || (thirst ?? 0) > .35;
  if (goal === "laptop") return jobs.has(goal) && carried(/laptop/i);
  if (["meal","music","sewing","drawing","writing","shopping","cut"].includes(goal)) return jobs.has(goal);
  return goal !== "read" || carried(/book/i);
}
