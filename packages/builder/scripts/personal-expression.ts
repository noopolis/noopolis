import { subjectLines, type SubjectEvidence } from "./personal-subjects.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { Speech } from "./personal-choice.ts";

export type Manner = "young" | "direct" | "warm" | "casual";
export type Relation = "parent" | "child" | "partner" | "friend" | "familiar" | "unfamiliar";
export type ReasonToTell = "draw" | "cut" | "missing" | "drawing" | "cutting" | "seenKitchen" | "requested"
  | "received" | "made" | "scheduled" | "tired" | "busy";
export interface Expression {
  item?: string;
  reason?: ReasonToTell;
  evidence?: "offered" | "gave";
  manner?: Manner;
  relation?: Relation;
  recent?: readonly string[];
  subject?: SubjectEvidence;
  title?: "Mom" | "Dad";
  brief?: boolean;
  shared?: boolean;
  morning?: boolean;
  eager?: boolean;
}
export interface ContactEvidence { id: string; evidence?: Expression["evidence"] }

export function mannerOf(spec: AgentMindSpec): Manner {
  if ((spec.age ?? 30) < 14) return "young";
  const traits = spec.traits?.join(" ") ?? "";
  if (/warm|caring|generous|friendly|gentle|expressive/i.test(traits)) return "warm";
  if (/pragmatic|plainspoken|independent|quiet|reserved/i.test(traits)) return "direct";
  return "casual";
}
export function relationTo(spec: AgentMindSpec, listener: string): Relation {
  const tie = spec.ties?.find(t => t.other === listener);
  if (!tie) return spec.knows?.includes(listener) ? "familiar" : "unfamiliar";
  if (/parent of/i.test(tie.type)) return tie.inward ? "parent" : "child";
  if (/partner|spouse/i.test(tie.type)) return "partner";
  return /friend/i.test(tie.type) ? "friend" : "familiar";
}

/** Only an item request can change addressee. Prior giving is evidence for whom to ask, never proof of current possession. */
export function relevantListener(s: Speech, near: readonly ContactEvidence[]) {
  if (s.act !== "ask" || s.topic !== "request" || s.source) return s.listener;
  return near.find(p => p.evidence === "offered")?.id ?? near.find(p => p.evidence === "gave")?.id ?? s.listener;
}

export function personalNews(reason: "received" | "made" | "scheduled" | "tired", item: string, listener: string): Speech {
  if (reason === "received") return { act: "answer", topic: "thanks", listener, fact: item };
  if (reason === "tired") return { act: "tell", topic: "wellbeing", listener, fact: "I'm tired" };
  if (reason === "made") return { act: "tell", topic: "food", listener, fact: "I made " + item };
  return { act: "tell", topic: "work", listener, fact: "I have a trip to " + item + " planned" };
}

function grounded(s: Speech, e: Expression) {
  if (s.topic === "hello" && !e.morning) return e.title ? ["Hi, " + e.title + "."] : s.act === "answer" ? ["Hey.", "Hi there."] : ["Hi.", "Hello."];
  if (e.subject) return subjectLines(e.subject);
  if (e.shared && s.act === "answer" && s.topic === "work" && s.fact) return [s.fact];
  const item = e.item, warm = e.manner === "warm", young = e.manner === "young", direct = e.manner === "direct";
  const familiar = e.relation === "partner" || e.relation === "child" || e.relation === "parent";
  if (item && s.act === "ask" && s.topic === "request") {
    if (e.shared && !e.evidence) {
      const title = e.title ? e.title + ", " : "";
      if (!e.reason) return [title + (title ? "can" : "Can") + " I borrow the " + item + "?",
        title + (title ? "have" : "Have") + " you got the " + item + "?"];
      if (young && e.title && e.reason === "draw") {
        return e.eager ? [title + "can I have some " + item + "?", title + "have you got any " + item + "?"]
          : [title + "could I borrow some " + item + "?", title + "do you happen to have " + item + "?"];
      }
      const need = e.reason === "draw" ? "draw" : "cut some cardboard";
      const ask = e.title ? "can" : "Can";
      return [title + ask + " I borrow some " + item + " to " + need + "?",
        title + (e.title ? "have" : "Have") + " you got " + item + "? " + (young ? "I want to " : "I need to ") + need + "."];
    }
    const why = e.reason === "draw" ? (young ? "I want to draw." : "I need them for my drawing.")
      : e.reason === "cut" ? "I need to cut some cardboard." : "";
    const question = e.evidence === "gave" ? "Do you still have the " + item + "?"
      : e.evidence === "offered" ? "Can I take those " + item + "?"
      : young && e.relation === "parent" ? "Can I have some " + item + "?"
      : direct ? "Can I borrow the " + item + "?" : "Could I borrow some " + item + "?";
    const first = why.startsWith("I need them") ? "I want to draw." : why;
    return [question + " " + why, first + " " + question].map(line => line.trim());
  }
  if (s.act === "decline") {
    if (e.shared && e.reason === "missing") {
      if (direct) return e.brief ? ["Not on me."] : ["I don't have them.", "No, not on me."];
      if (warm) return e.brief ? ["Sorry, I haven't."] : ["I haven't got any.", "I don't have them, sorry."];
      return young ? ["I haven't got them!"] : ["None here on me.", "I haven't got any."];
    }
    if (e.shared && young && e.reason === "drawing") return ["I'm using them!"];
    if (e.shared && e.reason === "seenKitchen") return ["Try the kitchen. I saw them there."];
    if (e.shared && e.reason === "busy") return ["Hands full."];
    if (e.reason === "seenKitchen" && item) return ["I saw the " + item + " in the kitchen.", "Last I saw the " + item + ", they were in the kitchen."];
    if (e.reason === "drawing") return young ? ["I'm drawing with them!", "But I'm still drawing with them."] : ["I'm still drawing with them.", "I'm using them for my drawing."];
    if (e.reason === "cutting") return ["I'm cutting cardboard with them.", "I still need them for the cardboard."];
    if (e.reason === "missing" && item) {
      if (warm && familiar) return ["Sorry, I don't have the " + item + ".", "I haven't got the " + item + ", sorry."];
      return direct ? ["I don't have the " + item + ".", "No " + item + " on me."] : ["I haven't got the " + item + ".", "I don't have the " + item + " with me."];
    }
    if (e.reason === "busy") return ["My hands are full.", "I've got my hands full."];
  }
  if (s.act === "offer" && item && e.reason === "requested") {
    if (e.shared) return ["Here."];
    return warm ? ["Of course. Here are the " + item + ".", "Here you go. The " + item + "."]
      : ["Here, take the " + item + ".", "Sure, here's what you asked for."];
  }
  if (e.shared && e.reason === "received") return [e.title ? "Thanks, " + e.title + "." : "Thanks."];
  if (e.shared && e.reason === "made" && item) return [item[0]!.toUpperCase() + item.slice(1) + " is ready."];
  if (e.shared && e.reason === "scheduled" && item) return ["I'm planning to go to " + item + " later."];
  if (e.reason === "received" && item && s.topic === "thanks")
    return ["Thanks for the " + item + ".", "Thank you for the " + item + "."];
  if (e.reason === "made" && item && s.act === "tell") return ["I made " + item + ".", "I've made some " + item + "."];
  if (e.reason === "scheduled" && item && s.act === "tell")
    return ["I've got a trip to " + item + " planned.", "I'm planning to go to " + item + " later."];
  if (e.reason === "tired" && s.act === "tell") return ["I'm feeling tired.", "I'm tired today."];
  if (s.act === "greet" && e.manner) {
    if (e.title) return ["Morning, " + e.title + "."];
    if (e.shared && warm && familiar) return ["Morning!", "Good morning."];
    if (warm && familiar) return ["Morning, love.", "Good morning, love."];
    if (young) return ["Hi!", "Morning!"];
    return direct ? ["Morning.", "Hello."] : ["Hey there.", "Good morning."];
  }
  if (s.act === "answer" && s.topic === "hello" && e.manner) {
    if (e.title) return ["Hi, " + e.title + "."];
    if (e.shared && warm && familiar) return ["Morning!", "Good morning."];
    if (young) return ["Morning!", "Hi!"];
    if (warm && familiar) return ["Morning to you too.", "Morning, love."];
    return direct ? ["Morning to you too.", "Hi there."] : ["Hey.", "Morning to you too."];
  }
  return undefined;
}

export function personalLines(s: Speech, fallback: string[]) {
  if (!s.expression) return fallback;
  const lines = grounded(s, s.expression) ?? fallback;
  const recent = new Set(s.expression.recent?.map(line => line.toLowerCase().trim()));
  const fresh = lines.filter(line => !recent.has(line.toLowerCase().trim()));
  return fresh.length ? fresh : lines;
}
