import type { AgentMindSpec } from "./society-bodies.ts";
import type { Drive, Needs, Option, Persona } from "./personal-choice.ts";

/** Match a declared occupation or personal goal, never a generated observation or another person's plans. */
export function interests(spec: AgentMindSpec) {
  const role = spec.role ?? "", goal = spec.goal ?? "";
  const projects = new Map<string, string>();
  function work(key: string, occupations: RegExp, subject: RegExp) {
    if (subject.test(goal)) projects.set(key, "personal goal");
    else if (occupations.test(role)) projects.set(key, role);
  }
  work("drawing", /pupil|illustrator|artist/i, /drawing|draw |sketch/i);
  work("cut", /craft|carpenter/i, /cardboard/i);
  work("laptop", /teacher|translator|editor|bookkeeper|accountant/i, /laptop|online|proofread/i);
  work("writing", /writer|journalist/i, /write a letter/i);
  work("meal", /chef|baker|cook/i, /cook|loaf|oven/i);
  work("music", /musician|cellist/i, /play something|rehears/i);
  work("sewing", /seamstress|tailor/i, /cotton masks|sew/i);
  work("read", /librarian|conservator/i, /read a|read the/i);
  if (/balance|solvent|bill|savings/i.test(goal)) projects.set("budget", "personal goal");
  if (/market|supermarket|shopping|groceries|milk and bread/i.test(goal)) projects.set("shopping", "personal goal");
  return projects;
}

/** One resident's work tempo changes the session length only on open-ended activities. */
export function workLength(o: Option, persona: Persona, offered: readonly string[], minutesLeft: number) {
  const action = o.params.action;
  if (!action || !o.motive || minutesLeft < 5) return;
  const length = persona.diligence > .7 && minutesLeft >= 15 ? 15 : persona.diligence > .47 ? 5 : 0;
  const choice = action + " for " + length + " min";
  if (length && offered.includes(choice)) {
    o.params.action = choice;
    o.requiresSec = 60 * length;
  }
}

export function rhythms(p: Persona, draw: (key:string) => number) {
  return {
    hunger: .7 + .6 * draw("appetite"), tiredness: .75 + .5 * draw("rest"),
    company: .45 + 1.15 * p.sociability, duty: .5 + p.diligence,
    curiosity: .55 + p.openness, comfort: .6 + .8 * draw("comfort"),
  };
}
export function snapshotNeeds(n: Needs) {
  for (const k of Object.keys(n) as Drive[]) n[k] = Math.round(n[k] * 1e6) / 1e6;
  return n;
}

/** Preference tells me which drink to make. A current need tells me whether to stop for one. */
export function wantsHotDrink(comfort: number, thirst: number, preference: number) {
  return thirst >= .35 || comfort >= .42 - .15 * preference;
}
