import { checkpoint } from "./personal-checkpoint.ts";
import type { Option, Needs } from "./personal-types.ts";
import { conversationTopic } from "./personal-conversation.ts";
import type { World } from "./society-world.ts";

interface Contact {
  met?:number;
  toldTired?:boolean;
  heardTired?:string;
  checked?:number;
  askedFood?:number;
  lastLine?:string;
}

/** My own statements and words I actually heard. Telling is never proof of reception. */
export function encounters(id:string) {
  const people=new Map<string,Contact>();
  // Food was just a topic. Nobody asks the whole family the same question one after the other.
  let food=-Infinity;
  const contact=(who:string)=>{
    let record=people.get(who);
    if (!record) { record={}; people.set(who,record); }
    return record;
  };
  const day=(w:World)=>Math.floor(w.homeMinute()/1440);
  function listen(w:World,needs:Needs) {
    for (const c of people.values()) if (needs.tiredness<.42) c.toldTired=false;
    for (const line of w.of(id).heard) {
      if (!line.speaker || !line.called || line.toward || line.band!=="clear" || line.untilSec===undefined
        || line.untilSec>w.seconds() || w.seconds()-line.untilSec>90) continue;
      const who=w.who(line.speaker);
      if (!who) continue;
      const c=contact(who);
      if (c.lastLine===line.line) continue;
      c.lastLine=line.line;
      if (line.text.includes("?") && conversationTopic(line.text)==="food") food=line.untilSec;
      if (/^(?:I'm (?:feeling )?tired|A bit tired)\b/i.test(line.text)) c.heardTired=line.line;
      if (/^(?:I'm (?:okay|rested)|Fine, thanks|Pretty good|I feel better)\b/i.test(line.text)) delete c.heardTired;
    }
  }
  function remember(w:World,o:Option) {
    const s=o.speech,listener=s?.listener ?? (o.params.action==="nod" && o.target);
    if (!listener) return;
    const c=contact(listener);
    c.met=day(w);
    if (!s) return;
    if (s.topic==="wellbeing" && (s.fact==="I'm tired" || s.fact==="tired")) c.toldTired=true;
    if (s.act==="ask" && s.topic==="wellbeing") c.checked=day(w);
    if (s.act==="ask" && s.topic==="food" && !s.fact && !s.expression?.mealSource) c.askedFood=food=w.seconds();
  }
  function filter(w:World,legal:Option[]) {
    const skipped:{listener:string;why:string}[]=[];
    for (let i=legal.length-1;i>=0;i--) {
      const s=legal[i]!.speech;
      // Personal talk remembers itself what was told and asked.
      if (!s || s.source || legal[i]!.talk) continue;
      const c=people.get(s.listener) ?? (w.changes.life===2 ? {} as Contact : undefined);
      if (!c) continue;
      const why=s.act==="greet" && c.met===day(w) ? "met today"
        : s.act==="tell" && s.fact==="I'm tired" && c.toldTired ? "already told them"
        : s.act==="ask" && s.topic==="wellbeing" && (c.checked===day(w) || c.heardTired) ? "already checked in"
        : s.act==="ask" && s.topic==="food" && !s.fact && !s.expression?.mealSource &&
          (w.seconds()-(c.askedFood ?? -Infinity)<4*3600 || w.changes.life===2 && w.seconds()-food<5400) ? "recent meal question" : undefined;
      if (why) {skipped.push({listener:s.listener,why});legal.splice(i,1);}
    }
    return skipped;
  }
  return {listen, clock:checkpoint({people},()=>({food}),state=>{({food}=state);}),remember,filter,met:(w:World,who:string)=>people.get(who)?.met===day(w),
    heard:(who:string)=>people.get(who)?.heardTired};
}
