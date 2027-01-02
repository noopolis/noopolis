import { DIRECTIONS } from "./society-staff-room.ts";
import { personalLines } from "./personal-expression.ts";
import { hash } from "./society-bodies.ts";
import type { Speech, Topic } from "./personal-choice.ts";

/** Interpret just the words that reached this person. No access to anyone's prompt. */
export function topicOf(text: string): Topic | undefined {
  if (/^(?:Morning to you too|Hi there|Hey|Hey, |Give me a second)\b/i.test(text) && !text.includes("?") && !/^Hey there/i.test(text)) return undefined;
  if (/^I(?:'m (?:off|heading out)| have to go)|need to get going/i.test(text)) return "leaving";
  if (!text.includes("?") && /^(hi|hey|hello|morning|good morning)\b/i.test(text)) return "hello";
  if (/^(?:please |could (?:you|I) |can (?:you|I) |would you )?(?:borrow|pass|hand|lend|give|bring|help)\b/i.test(text)) return "request";
  if (!text.includes("?")) return undefined;
  if (/\b(?:pay|checkout|check out)\b/i.test(text)) return "payment";
  if (/what time|when (?:is|do)/i.test(text)) return "time";
  if (/available|in stock|do you have|is there any|where.*(?:milk|bread|eggs)/i.test(text)) return "stock";
  if (/\b(?:hungry|breakfast|coffee|mate(?!,)|tea|food|eat|eaten)\b/i.test(text)) return "food";
  if (/how (?:is|are|was)|how's|okay\?/i.test(text)) return "wellbeing";
  return "work";
}

/** A closed wording grammar. Only an observed slot can introduce a factual claim.
 * Nothing generated is copied to the world unless the entire line is licensed. */
function basicLines(s: Speech) {
  const fact = s.fact;
  if (s.topic==="washroom") return [s.act==="ask" ? "Is there a bathroom I can use?" :
    fact==="directions" ? DIRECTIONS : "Sorry, I can't let you back there."];
  if (s.topic==="food" && fact==="something to eat") return ["Can we eat?"];
  if (s.topic==="food" && fact==="Food is ready") return ["Food is ready."];
  if (s.topic==="food" && fact==="let me check") return ["Let me see what we have."];
  switch (s.act) {
    case "greet": return ["Hello.", "Hey there.", "Hi."];
    case "ask": if (s.topic === "request" && fact) return ["Can I borrow some " + fact + "?", "Could you pass me the " + fact + "?"];
      return s.topic === "food" ? ["Are you hungry?", "Hungry?"]
      : s.topic === "stock" && fact ? ["Do you have " + fact + "?", "Is there any " + fact + "?"]
      : ["How are you doing?", "Everything okay?"];
    case "part": return ["I'm off now.", "I have to go.", "I'm heading out."];
    case "decline": return ["Not right now, sorry.", "Sorry, I can't.", "Not just yet."];
    case "offer":
      if (fact && /(?:pencils|crayons|scissors|keys|glasses)$/i.test(fact)) return ["Here are the " + fact + ".", "Sure, take the " + fact + "."];
      return fact ? ["Here's the " + fact + ".", "This " + fact + " is for you."] : ["Here you go.", "For you."];
    case "tell": return fact ? [fact + ".", "Hey, " + fact + "."] : ["Just a moment.", "One moment."];
    case "answer":
      switch (s.topic) {
        case "hello": return ["Hi there.", "Hey."];
        case "leaving": return ["Take care.", "See you.", "Bye."];
        case "wellbeing": return fact === "tired" ? ["A bit tired.", "I'm tired."] : ["Fine, thanks.", "I'm okay, thanks.", "Pretty good."];
        case "food": return fact === "hungry" ? ["I'm hungry.", "Yes, I could eat."] : ["I'm okay for now.", "No thanks."];
        case "payment": return fact === "ready" ? ["Yes, I'm ready to pay.", "Yes, please."] : ["Not yet, thanks.", "I'm still looking."];
        case "time": if (fact) return ["At " + fact + ".", "It's at " + fact + "."]; break;
        case "request": return ["Sure.", "Okay.", "Of course."];
        case "thanks": return ["Thanks.", "Thank you."];
        case "stock": if (fact) return ["Yes, " + fact + ".", "It's " + fact + "."]; break;
      }
      return ["I'm not sure.", "I don't know.", "I'm not certain."];
  }
}

export function wordings(s: Speech) {
  if (s.lines?.length) return [...s.lines];
  return personalLines(s, basicLines(s));
}

export function speechPrompt(s: Speech, seed: number, retry: boolean) {
  const lines = wordings(s);
  const start = hash(seed + "/order") % lines.length;
  return {
    system: "Choose one allowed way to speak. Return only that exact line, no quotes or explanation.",
    prompt: [s.act, s.topic, s.fact ?? "", ...(s.expression ? ["Your wording and evidence: " + JSON.stringify(s.expression)] : []), retry ? "Copy one line exactly." : "Use everyday speech.", ...lines.slice(start), ...lines.slice(0, start)].join("\n"),
  };
}
export type SayLine = (system: string, prompt: string, signal: AbortSignal) => Promise<string>;
export async function express(s: Speech, seed: number, ask: SayLine | undefined, signal: AbortSignal) {
  const lines = wordings(s);
  let attempts = 0;
  while (ask && attempts < 2 && !signal.aborted) {
    const { system, prompt } = speechPrompt(s, seed, attempts > 0);
    attempts++;
    try {
      const line = (await ask(system, prompt, signal)).trim();
      if (lines.includes(line)) return { line, attempts, route: "words" as const };
    } catch { if (signal.aborted) break; }
  }
  return { line: lines[hash(seed + "/plain") % lines.length] ?? "Sorry.", attempts, route: attempts ? "fallback" as const : "plain" as const };
}
