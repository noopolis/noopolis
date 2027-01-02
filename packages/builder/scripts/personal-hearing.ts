import { checkpoint } from "./personal-checkpoint.ts";
import type { Option, PersonalFacts, Speech } from "./personal-choice.ts";
import type { AgentState, HeardLine } from "./society-world-types.ts";

/** A question is about a particular person. A masked voice or a question aimed
 * at someone else tells me nothing about them. New activities need fresh evidence. */
const question = (text:string) => {
  if (!text.includes("?")) return;
  if (/\bwatch\b/i.test(text)) return "drawing";
  if (/\b(read|book)\b/i.test(text)) return "reading";
  if (/\b(cooking|making)\b/i.test(text)) return "cooking";
  if (/\b(hungry|breakfast|eaten)\b/i.test(text)) return "food";
  if (/how are|okay\?|you all right/i.test(text)) return "wellbeing";
  if (/\b(?:did you find|any luck with) the /i.test(text)) return "follow";
  if (/\bstill (?:planning|going)/i.test(text)) return "plans";
  return undefined;
};
const clear = (line:HeardLine, now:number, age:number) => line.band === "clear" && line.untilSec !== undefined
  && line.untilSec <= now && now-line.untilSec < age;

export function alreadyAsked(me:AgentState, s:Speech, now:number) {
  if (s.act !== "ask" || s.topic === "request" || s.source) return false;
  const kind=s.expression?.subject?.kind ?? s.topic;
  return me.heard.some(l=>l.toward?.id===s.listener && clear(l,now,60) && question(l.text)===kind &&
    (!s.expression?.subject?.item || l.text.toLowerCase().includes(s.expression.subject.item.toLowerCase())));
}

export function hearing() {
  let answered:{kind:string; at:number}|undefined;
  const used = new Set<string>();
  function remember(o:Option, now:number, cue?:string) {
    const kind = cue && question(cue);
    if (kind && (o.params.action==="nod" || o.speech?.act==="answer")) answered={kind,at:now};
    if (o.speech?.expression?.mealSource) used.add(o.speech.expression.mealSource);
  }
  function acknowledged(line:HeardLine,now:number) {
    return !!answered && now-answered.at<12 && answered.kind===question(line.text)
      && (line.startedSec ?? line.untilSec ?? now)<=answered.at;
  }
  function meal(me:AgentState,near:PersonalFacts["inEarshot"],nameOf:(id:string)=>string,now:number) {
    const declined = new Set<string>();
    for(const l of [...me.heard].reverse()){
      if (!clear(l,now,90) || used.has(l.line) || !l.speaker) continue;
      const who=near.find(p=>p.familiar && p.warmth>=.5 && nameOf(p.id)===l.speaker);
      if (!who || declined.has(who.id)) continue;
      if (/^(?:I'm okay for now|No thanks|Not hungry)\b/i.test(l.text)) { declined.add(who.id); continue; }
      if (/^(?:I'm hungry|Yes, I could eat|I could eat|Yeah, I'm hungry)[.!]?$/i.test(l.text))
        return {source:l.line,speaker:who.id,at:l.untilSec!};
    }
    return undefined;
  }
  return {remember,acknowledged,meal,clock:checkpoint({used},()=>answered ?? null,state=>{answered=state ?? undefined;})};
}

export function seenReply(me: AgentState, from: string, since:number, now:number, inquiry?:Speech) {
  return me.gestures?.some(g=>g.from===from && g.at>=since && g.at<=now)
    || inquiry && me.witnessedNods?.some(g=>g.from===from && g.at>=since && g.at<=now && me.heard.some(l=>
      l.toward?.id===from && l.speaker===g.toName && clear(l,g.at,15) && question(l.text)===(inquiry.expression?.subject?.kind ?? inquiry.topic)));
}
