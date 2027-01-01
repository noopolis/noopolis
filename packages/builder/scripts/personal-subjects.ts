import type { Option, Speech } from "./personal-choice.ts";
import type { Relation } from "./personal-expression.ts";
import type { World } from "./society-world.ts";

export type Subject = "drawing" | "playful" | "reading" | "cooking" | "follow" | "plans" | "thanksAgain" | "concern";
export interface SubjectEvidence {
  kind: Subject;
  key: string;
  source: string;
  item?: string;
}
export interface Sharing {
  listener: string;
  tie: Relation;
  warmth: number;
  sociability: number;
  company: number;
  stress: number;
  busy: boolean;
  elapsed: number;
}
export function visibleActivity(w: World, id: string, listener: string) {
  // Visible work is already limited by walls and range. Never ask for the listener's task or plans.
  const entries: readonly { taskId:string; agent?:string; action?:string }[] = w.workInSight(id).entries;
  return entries.find(e => e.agent === listener);
}

export function subjects(id: string) {
  const spoken = new Set<string>(), helped = new Map<string,{ at:number; item:string }>();
  function remember(o: Option, now:number) {
    const evidence = o.speech?.expression?.subject;
    if (evidence) spoken.add(evidence.key);
    if (o.speech?.topic === "thanks") helped.delete(o.speech.listener);
    if (o.verb === "hand" && o.target) spoken.add(o.target + "/follow");
    if (o.verb === "take" && o.basis === "offer" && o.target && o.params.item)
      helped.set(o.target,{ at:now, item:o.params.item });
  }
  function consider(w: World, h: Sharing): Speech | undefined {
    const { listener, tie, stress, busy } = h;
    const now = w.seconds();
    const willingness = h.sociability + .55 * h.company + .65 * h.warmth - (busy ? .27 : 0) - .22 * stress;
    if (h.elapsed < 25 + 55 * (1 - h.sociability) || willingness < .8 || h.warmth < .55) return;
    const seen = visibleActivity(w,id,listener);
    const heard = w.of(id).heard.filter(l => l.speaker === w.nameOf(listener) && l.called && !l.toward && l.band === "clear"
      && now - (l.untilSec ?? now) >= 25 && now - (l.untilSec ?? now) < 600);
    const close = tie === "parent" || tie === "partner" || tie === "child" || tie === "friend";
    function make(kind:Subject, source:string, item?:string): Speech | undefined {
      const key = kind === "concern" ? kind : listener + "/" + (kind === "playful" ? "drawing" : kind);
      if (spoken.has(key)) return;
      const ask = kind !== "playful" && kind !== "thanksAgain" && kind !== "concern";
      return { act:ask ? "ask" : "tell", topic:"work", listener, fact:kind, expression:{subject:{kind,key,source,...(item && {item})}} };
    }
    if (close && stress > .68 && tie !== "child") {
      const worry = make("concern","my stress");
      if (worry) return worry;
    }
    if (seen) {
      const doing = seen.action;
      const subject = doing === "draw" || doing === "sketch" ? make(tie === "child" && h.sociability > .6 && stress < .35 ? "playful" : "drawing",seen.taskId)
        : doing === "read" ? make("reading",seen.taskId) : doing === "cook" ? make("cooking",seen.taskId) : undefined;
      if (subject) return subject;
    }
    const gift = helped.get(listener);
    if (gift && now - gift.at > 45 && now - gift.at < 600 && w.of(id).items.some(i => i.label === gift.item)) {
      const thanks = make("thanksAgain","received/" + gift.at,gift.item);
      if (thanks) return thanks;
    }
    if (!close) return;
    for (const line of heard.slice().reverse()) {
      if (/^(?:I've got a trip to .+ planned|I'm planning to go to .+ later)\.$/.test(line.text)) return make("plans",line.line);
      const item = /\b(pencils|scissors)\b/i.exec(line.text)?.[0]?.toLowerCase();
      if (item && line.text.includes("?") && /borrow|can i have|pass me|have you got|do you happen to have/i.test(line.text) &&
          !w.of(id).said.some(s => s.addressed === line.speaker && (s.untilSec ?? 0) > (line.untilSec ?? now) && /^here|^sure/i.test(s.text)))
        return make("follow",line.line,item);
    }
    return;
  }
  return { consider, remember };
}

export function subjectLines(s: SubjectEvidence) {
  switch (s.kind) {
    case "drawing": return ["What are you drawing?", "What's the drawing of?"];
    case "playful": return ["Easy there, little artist!", "Look at you go, little artist!"];
    case "reading": return ["How's the book?", "Any good, that book?"];
    case "cooking": return ["What's cooking?", "What are you making?"];
    case "follow": return ["Did you find the " + s.item + "?", "Any luck with the " + s.item + "?"];
    case "plans": return ["Still going later?", "Still planning to go?"];
    case "thanksAgain": return ["Oh, thanks for the " + s.item + ".", "Thanks for the " + s.item + ", by the way."];
    case "concern": return ["I'm a bit on edge.", "Feeling a bit tense."];
  }
}

export function subjectAnswer(text: string, w: World, id:string, listener:string, destination?:string): string | undefined {
  const task = w.activeTasks.get(id);
  const item = /^(?:Did you find|Any luck with) the (pencils|scissors)\?$/i.exec(text)?.[1];
  if (item) {
    const held = w.of(id).items.some(i => i.label.toLowerCase().includes(item));
    if (held || (item === "pencils" && w.propContext(id).drawing.length)) return "Got them.";
    return "I don't have them on me.";
  }
  if (/^Still (going later|planning to go)\?/.test(text)) {
    const plan = w.of(id).said.slice().reverse().find(s => s.addressed === w.nameOf(listener) && s.text.startsWith("I'm planning to go to "));
    return destination && plan?.text === "I'm planning to go to " + destination + " later." ? "That's the plan." : "I'm not sure.";
  }
  if (task && /drawing( of)?\?/.test(text) && /^(draw|sketch)$/.test(task.action)) return "Still working on it.";
  if (task?.action === "cook" && /^(What's cooking|What are you making)\?/.test(text)) return "Just making some food.";
  if (task?.action === "read" && /book\?/.test(text)) return "I'm still reading.";
  return;
}
