// A choice and what it came from in words a viewer can read: the act, and the facts of that person that spoke for it most.
import type { CognitionFeedEntry } from "./society-cognition-bridge.ts";
import type { Option, Reason } from "./personal-choice.ts";

const WHY: Readonly<Record<string, string>> = {
  preference: "likes it", habit: "a habit", curiosity: "curious", intention: "had planned it", duty: "sense of duty", comfort: "comfort",
  hunger: "hungry", company: "wants company", relationship: "a close tie", sociability: "likes to talk", "within reach": "close at hand",
  addressed: "was spoken to", request: "was asked for it", offer: "was offered it", "time to leave": "time to leave",
  "visible acknowledgement": "wants to greet without words", "short rest": "a short rest", rest: "a rest",
};
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const the = (thing: string): string => /^(the|my|a|an)\b|^\p{Lu}|^aisle/u.test(thing) ? thing : "the " + thing;
const SAYS: Readonly<Record<string, string>> = { greet: "greet", ask: "ask", tell: "tell something to", answer: "answer", offer: "offer help to", part: "say goodbye to" };

/** The act in a few words: "Go to the kitchen", "Ask Lucía", "Cup of mate: drink". A home's "desk" is whatever seat the
 * room has, so there the room is named (`homeRoom`), as the picture shows it. */
export function actWords({ verb, params, speech, target }: Option, nameOf: (id: string) => string, homeRoom?: string): string {
  const text = (key: string): string => typeof params[key] === "string" ? params[key] : "";
  const to = target ? nameOf(target) : text("to").replace(/^@/, "");
  switch (verb) {
    case "go": return "Go to " + the(text("to"));
    case "say": return capital((SAYS[speech?.act ?? ""] ?? "talk to") + " " + (speech ? nameOf(speech.listener) : to));
    case "take": return "Take " + the(text("item"));
    case "hand": return "Hand " + the(text("item")) + " to " + to;
    case "wait": return "Wait" + (text("for") ? ": " + text("for") : "");
    case "use": if (homeRoom && text("thing") === "desk") return capital(text("action").replace(/^use /, "use the ")) + " in the " + homeRoom;
      return text("thing").startsWith("@") ? capital(text("action")) + " to " + to : capital(text("thing")) + ": " + text("action");
    default: return capital(verb);
  }
}

/** A fact in plain words; a job speaks for itself: "Teacher" is "is a teacher". */
const say = (fact: string): string => WHY[fact] ?? (/^\p{Lu}\p{Ll}/u.test(fact) ? (/^[AEIOU]/.test(fact) ? "is an " : "is a ") + fact.charAt(0).toLowerCase() + fact.slice(1) : fact);

/** The choice for the person's panel, or nothing for a plain pause between two things. */
export function choiceEntry(option: Option, reasons: readonly Reason[], nameOf: (id: string) => string, homeRoom?: string): CognitionFeedEntry | undefined {
  const spoke = reasons.filter((reason) => reason.points > 0).sort((a, b) => b.points - a.points);
  if (!spoke.length || option.verb === "wait" && /rest$/.test(spoke[0]!.fact)) return;
  const strong = spoke.filter(({ share, fact }, at) => at === 0 || share >= .1 && fact !== "within reach").slice(0, 3);
  return { kind: "choice", title: actWords(option, nameOf, homeRoom), text: strong.map(({ fact, share }) => say(fact) + " " + Math.round(share * 100) + "%").join(", ") };
}
