import type { AgentMindSpec } from "./society-bodies.ts";
import type { Drive, Needs, Option, Persona } from "./personal-choice.ts";

/** A small vocabulary of activities, used only with a first-person or imperative
 * action, an occupation, or an instrument owned at the start. Never mine a
 * sentence about a third party for a project. */
export function interests(spec: AgentMindSpec) {
  const role = spec.role ?? "";
  const kit = (spec.items ?? []).filter(i => i.count > 0).map(i => i.label);
  const own = (spec.goal ?? "").split(/[.!?;\n]/).map(s => s.trim()
    .replace(/^I\s+(?:(?:want|need|plan|hope|like|love|intend)\s+to\s+|will\s+)?/i, ""))
    .filter(s => !/\b(?:his|her|their|someone|help|teach|watch|encourage)\b|['’]s\b/i.test(s));
  const projects = new Map<string,string>();
  function work(key:string, occupation:RegExp, action:RegExp, equipment?:RegExp) {
    if (own.some(s => action.test(s))) projects.set(key,"personal goal");
    else if (occupation.test(role)) projects.set(key,role);
    else if (equipment && kit.some(label => equipment.test(label))) projects.set(key,"my equipment");
  }
  work("drawing",/\b(illustrator|artist|cartoonist)\b/i,/^(?:draw|sketch|illustrate|finish (?:my |the )?(?:\w+ )?(?:drawing|sketch))\b/i,/\b(sketchbook|drawing book|crayons|colored pencils)\b/i);
  work("cut",/\b(carpenter|craftsman|craftswoman|craftsperson)\b/i,/^(?:cut|need) (?:some |the )?cardboard\b/i,/\bcardboard\b/i);
  work("laptop",/\b(teacher|translator|editor|bookkeeper|accountant)\b/i,/^(?:proofread|type|translate|work (?:online|on (?:my |the )?laptop))\b/i,/\blaptop\b/i);
  work("writing",/\b(writer|journalist|poet)\b/i,/^write\b/i);
  work("meal",/\b(chef|baker|cook)\b/i,/^(cook|bake|prepare (?:a |the )?(meal|lunch|dinner|breakfast))\b/i);
  work("music",/\b(musician|cellist|pianist|violinist)\b/i,/^(?:rehearse|(?:play|practi[sc]e) (?:my |the )?(?:violin|cello|piano|guitar|music))\b/i,/\b(cello|piano|violin|guitar)\b/i);
  work("sewing",/\b(seamstress|tailor|dressmaker)\b/i,/^(sew|knit|hem|stitch|mend)\b/i,/\b(sewing kit|knitting needles)\b/i);
  work("read",/\b(librarian|conservator)\b/i,/^read\b/i,/\b(novel|paperback)\b/i);
  if (own.some(s => /^(?:budget|pay (?:my |the )?bills|check (?:my |the )?balance|save money)\b/i.test(s))) projects.set("budget","personal goal");
  if (own.some(s => /^(?:buy|shop for|go shopping)\b/i.test(s))) projects.set("shopping","personal goal");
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
