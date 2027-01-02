import { projectClauses } from "./personal-projects.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { Drive, Needs, Option, Persona } from "./personal-choice.ts";

/** Occupation and possessions are independent evidence. A missed or denied goal
 * cannot contribute another person's work. Cardboard alone is a material, not an assignment. */
export function interests(spec: AgentMindSpec, result = "literal") {
  const role = spec.role ?? "";
  const kit = (spec.items ?? []).filter(i => i.count > 0).map(i => i.label);
  const projects = new Map<string,string>();
  function work(key:string, occupation:RegExp, equipment?:RegExp) {
    if (occupation.test(role)) projects.set(key,role);
    else if (equipment && kit.some(label => equipment.test(label))) projects.set(key,"my equipment");
  }
  work("drawing",/\b(illustrator|artist|cartoonist)\b/i,/\b(sketchbook|drawing book|crayons|colored pencils)\b/i);
  work("cut",/\b(carpenter|craftsman|craftswoman|craftsperson)\b/i);
  work("laptop",/\b(teacher|translator|editor|bookkeeper|accountant)\b/i,/\blaptop\b/i);
  work("writing",/\b(writer|journalist|poet)\b/i);
  work("meal",/\b(chef|baker|cook)\b/i);
  work("music",/\b(musician|cellist|pianist|violinist)\b/i,/\b(cello|piano|violin|guitar)\b/i);
  work("sewing",/\b(seamstress|tailor|dressmaker)\b/i,/\b(sewing kit|knitting needles)\b/i);
  work("read",/\b(librarian|conservator)\b/i,/\b(novel|paperback)\b/i);
  const goals = result==="literal" ? projectClauses(spec).map(c=>c.activity) : result.split("+");
  for (const key of goals) if (key && key!=="none") projects.set(key,"personal goal");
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

/** How the day starts for this person. Body readings replace it as soon as there are any. */
export function firstNeeds(p: Persona, draw: (key:string) => number, pace?: { appetite: number; washing: number }): Needs {
  return { hunger: pace ? .08 + .52 * pace.appetite : .1 + .27 * draw("breakfast"), tiredness: .08 + .23 * draw("rest"), company: .22 + .6 * draw("company"),
    duty: .25 + .55 * p.diligence, curiosity: .15 + .63 * p.openness, comfort: pace ? .12 + .68 * pace.washing : .23 + .5 * draw("comfort") };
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
