// The pieces of a person's present state that one wake may carry, in the manner of Concordia's components: each piece
// decides whether it applies and writes one line, and the assembled lines are deduplicated and capped so a wake never
// grows with the number of pieces. The plan each person is following is kept here too.
import { clockTime } from "@noopolis/model";
import type { AgentMindSpec } from "./society-bodies.ts";

export interface ActivePlan { goal: string; steps: string[]; updatedMin: number }

export interface MindComponentContext {
  agentId: string;
  nowMin: number;
  placeKind?: string;
  room?: string;
  bodyText?: string;
  sleepText?: string;
  pantryText?: string;
  /** How far this moment is from what the person expected, 0..1. */
  surpriseScore?: number;
  surpriseReasons?: readonly string[];
  activePlan?: ActivePlan;
  /** Places outside home already visited today (keeps S1 from repeating a completed errand). */
  visitedToday?: readonly string[];
  /** Promises and intentions that are due now. */
  prospectiveCues?: readonly string[];
  /** What the person believes about the people present or on the phone. */
  tomNotes?: readonly string[];
  /** What the person just settled on in private. */
  deliberationStance?: string;
  /** Pieces the run turned on; an unset one is off. */
  features: { interoception?: boolean; pantry?: boolean; surprise?: boolean; concordiaComponents?: boolean; theoryOfMind?: boolean };
}

export interface MindComponent { id: string; enabled(ctx: MindComponentContext): boolean; render(ctx: MindComponentContext): string }

/** The surprise from which a wake says what was unexpected. */
export const SURPRISE_NOTE = 0.35;
/** Characters one piece may take. */
export const LINE_CAP = 220;
/** Characters all pieces may take together, line breaks included. */
export const CONTEXT_CAP = 1200;
/** The shortest cut line still worth reading. */
const SHORTEST = 24;
const DAY_MINUTES = 24 * 60;
const MAX_STEPS = 5;

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();
const key = (text: string): string => oneLine(text).toLowerCase().replace(/[.!?;,]+$/, "");

/** The distinct, non-empty texts, each on one line, in order. */
function distinct(texts: readonly (string | undefined)[]): string[] {
  const seen = new Set<string>();
  return texts.map((text) => oneLine(text ?? "")).filter((text) => {
    if (!key(text) || seen.has(key(text))) return false;
    seen.add(key(text));
    return true;
  });
}

/** At most `max` characters, cut at a whole word. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max - 1), space = head.lastIndexOf(" ");
  return (space > max / 2 ? head.slice(0, space) : head).replace(/[\s,;:]+$/, "") + "…";
}

const list = (texts: readonly string[] | undefined, max: number): string =>
  distinct(texts ?? []).slice(0, max).map((text) => text.replace(/[.;]+$/, "")).join("; ");

/** A home's kitchen: the room is named one, and the place is not known to be anything but a home. */
const inKitchen = (ctx: MindComponentContext): boolean =>
  /\bkitchen\b/i.test(ctx.room ?? "") && (ctx.placeKind === undefined || ctx.placeKind === "home");

export const DEFAULT_MIND_COMPONENTS: readonly MindComponent[] = [
  {
    id: "bodyBudget",
    enabled: (ctx) => ctx.features.interoception === true,
    render: (ctx) => distinct([ctx.bodyText, ctx.sleepText]).join(" "),
  },
  {
    id: "pantry",
    enabled: (ctx) => ctx.features.pantry === true && inKitchen(ctx),
    render: (ctx) => ctx.pantryText ?? "",
  },
  {
    id: "surprise",
    enabled: (ctx) => ctx.features.surprise === true && (ctx.surpriseScore ?? 0) >= SURPRISE_NOTE,
    render: (ctx) => {
      const reasons = list(ctx.surpriseReasons, 2);
      return reasons ? "Not what you expected: " + reasons + "." : "Something here is not what you expected.";
    },
  },
  {
    id: "prospective",
    enabled: (ctx) => ctx.features.concordiaComponents === true,
    render: (ctx) => {
      const cues = list(ctx.prospectiveCues, 3);
      return cues ? "You meant to do this now: " + cues + "." : "";
    },
  },
  {
    id: "activePlan",
    enabled: (ctx) => ctx.features.concordiaComponents === true && (ctx.activePlan !== undefined || Boolean(ctx.visitedToday?.length)),
    render: (ctx) => {
      const goal = oneLine(ctx.activePlan?.goal ?? "").replace(/[.;]+$/, ""), steps = list(ctx.activePlan?.steps, 3);
      const done = ctx.placeKind === "home" && ctx.visitedToday?.length ? "Already went today: " + list(ctx.visitedToday, 3) + "." : "";
      return [goal && "Your plan: " + goal + ".", steps && "Next: " + steps + ".", done].filter(Boolean).join(" ");
    },
  },
  {
    id: "theoryOfMind",
    enabled: (ctx) => ctx.features.theoryOfMind === true,
    render: (ctx) => {
      const notes = list(ctx.tomNotes, 3);
      return notes ? "Your impression, which may be wrong: " + notes + "." : "";
    },
  },
  {
    // No feature of its own: a stance exists only when the person just thought something over.
    id: "stance",
    enabled: (ctx) => ctx.deliberationStance !== undefined,
    render: (ctx) => {
      const stance = oneLine(ctx.deliberationStance ?? "");
      return stance ? "Privately settled (act on it now, never quote it): " + stance : "";
    },
  },
];

// When the cap is tight, what matters most to this very turn keeps its room first.
const FIRST_KEPT = ["stance", "prospective", "surprise"];
const rank = (id: string): number => {
  const at = FIRST_KEPT.indexOf(id);
  return at < 0 ? FIRST_KEPT.length : at;
};

/** The lines of the pieces that apply, in the pieces' order, without repeats and within `maxChars` in all. */
export function assembleMindComponents(ctx: MindComponentContext, components: readonly MindComponent[] = DEFAULT_MIND_COMPONENTS, maxChars = CONTEXT_CAP): string[] {
  const seen = new Set<string>();
  const lines = components.flatMap((component, order) => {
    const text = component.enabled(ctx) ? clip(oneLine(component.render(ctx)), LINE_CAP) : "";
    if (!key(text) || seen.has(key(text))) return [];
    seen.add(key(text));
    return [{ id: component.id, order, text }];
  });
  let left = maxChars;
  const kept: { order: number; text: string }[] = [];
  for (const line of [...lines].sort((a, b) => rank(a.id) - rank(b.id) || a.order - b.order)) {
    const room = left - (kept.length ? 1 : 0);
    if (line.text.length > room && room < SHORTEST) continue;
    const text = clip(line.text, room);
    kept.push({ order: line.order, text });
    left = room - text.length;
  }
  return kept.sort((a, b) => a.order - b.order).map((line) => line.text);
}

export interface PlanStore {
  get(agentId: string): ActivePlan | undefined;
  set(agentId: string, goal: string, steps: readonly string[], nowMin: number): ActivePlan;
  /** The rest of the person's ordinary day as a first plan; a plan already kept stays. */
  seedFromSpec(spec: Pick<AgentMindSpec, "id" | "home" | "day" | "meals">, nowMin: number): ActivePlan | undefined;
  /** Drops the step `completedHint` tells of; a plan with no step left is over. */
  advance(agentId: string, completedHint: string): ActivePlan | undefined;
}

const FILLER = new Set(["the", "and", "for", "with", "from", "have", "had", "been", "about", "then", "that", "this", "her", "his", "your"]);
const words = (text: string): Set<string> =>
  new Set(text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").split(" ").filter((word) => word.length > 2 && !/^\d+$/.test(word) && !FILLER.has(word)));

/** How much of a step the hint tells of, 0..1. */
function covered(step: string, hint: ReadonlySet<string>): number {
  const wanted = [...words(step)];
  return wanted.length ? wanted.filter((word) => hint.has(word)).length / wanted.length : 0;
}

/** A place id as words: "corner-cafe/common" reads "corner cafe". */
const placeWords = (id: string): string => (id.split("/")[0] ?? id).replace(/[-_]+/g, " ").trim();

/** What is left of the person's day at `minute`, soonest first. */
function restOfDay(spec: Pick<AgentMindSpec, "home" | "day" | "meals">, minute: number): string[] {
  const legs = (spec.day ?? []).map((leg) => ({ at: leg.at, text: leg.to === spec.home ? "head home" : "go to " + placeWords(leg.to) }));
  const meals = (spec.meals ?? []).map((meal) => ({ at: meal.start, text: "have " + meal.kind }));
  return [...legs, ...meals].filter((item) => item.at >= minute).sort((a, b) => a.at - b.at)
    .map((item) => item.text + " at " + clockTime(item.at));
}

/** The plan each person follows, by agent id. */
export function createPlanStore(): PlanStore {
  const plans = new Map<string, ActivePlan>();
  const set: PlanStore["set"] = (agentId, goal, steps, nowMin) => {
    const plan = { goal: oneLine(goal), steps: distinct(steps).slice(0, MAX_STEPS), updatedMin: nowMin };
    plans.set(agentId, plan);
    return plan;
  };
  return {
    get: (agentId) => plans.get(agentId),
    set,
    seedFromSpec(spec, nowMin) {
      const current = plans.get(spec.id);
      if (current && Math.floor(current.updatedMin / DAY_MINUTES) === Math.floor(nowMin / DAY_MINUTES)) return current;
      const steps = restOfDay(spec, ((nowMin % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES);
      return steps.length ? set(spec.id, "get through an ordinary day", steps, nowMin) : undefined;
    },
    advance(agentId, completedHint) {
      const plan = plans.get(agentId);
      if (!plan) return undefined;
      const hint = words(completedHint);
      let done = -1, best = 0.34;
      plan.steps.forEach((step, at) => {
        const score = covered(step, hint);
        if (score > best) { done = at; best = score; }
      });
      if (done < 0) return plan;
      const steps = plan.steps.filter((_step, at) => at !== done);
      if (!steps.length) { plans.delete(agentId); return undefined; }
      const next = { ...plan, steps };
      plans.set(agentId, next);
      return next;
    },
  };
}
