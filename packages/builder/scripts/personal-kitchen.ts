import type { World } from "./society-world.ts";
import type { Option, PersonalFacts } from "./personal-types.ts";
import { handsFull } from "./society-carrying.ts";

export function kitchenAttention(id:string) {
  // A sound carries neither the maker's name nor the contents of the pot.
  function pending(w:World) {
    return w.kitchen.recent(id,w.placeOf(id)?.id,w.seconds());
  }
  function listen(w:World,personal:boolean,alreadyServed:boolean,exits:readonly string[],add:(o:Option)=>void) {
    const sound=pending(w);
    if (!sound) return;
    w.kitchen.heard.delete(id);
    const me=w.of(id);
    const wantsCup=personal || !alreadyServed;
    if (wantsCup && w.zoneOf(id)!=="kitchen" && exits.includes("kitchen") && !w.fixed(id)
        && !me.openCup && !handsFull(me) && !me.items.some(i=>i.use==="drink"))
      add({verb:"go",params:{to:"kitchen"},goal:"pour",drive:"comfort",finish:false});
    return {strength:sound.strength,at:sound.at,personal};
  }
  return {pending,listen};
}

export function kettleScore(f:PersonalFacts,o:Option,add:(reason:string,value:number)=>void) {
  const cue=f.kitchenCue;
  if (!cue || o.goal!=="pour" || o.verb!=="go") return false;
  add("kitchen click",cue.strength==="clear"?1:-1);
  if (cue.personal) add("water I wanted",9);
  else {
    add("comfort",4*f.needs.comfort);
    add("usual drink",f.persona.habit==="drink"?1:-2);
    add("taste",f.persona.tastes.pour ?? 0);
    if (f.busy) add("attention on work",-2*f.persona.diligence);
    if (f.recent.some(a=>a.ok && a.goal==="sip" && f.now-a.at<420)) add("already drank",-8);
  }
  return true;
}
