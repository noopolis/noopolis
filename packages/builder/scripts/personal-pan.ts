import type { AgentMindSpec } from "./society-bodies.ts";
import type { World } from "./society-world.ts";
import type { Option, PersonalFacts } from "./personal-types.ts";

export function scent(w:World,id:string) {
  const cue=w.kitchen.scents.get(id);
  if (cue && w.placeOf(id)?.id===cue.place && w.seconds()-cue.at<=25) return cue;
  return;
}

export function stoveOptions(w:World,spec:AgentMindSpec,actions:readonly string[],exits:readonly string[],
  add:(o:Option)=>void):PersonalFacts["stove"] {
  const {id}=spec, odor=scent(w,id);
  const action=actions.find(a=>a==="tend pan" || a==="wipe stove");
  if (!action && !odor) return;
  if (odor) w.kitchen.scents.delete(id);
  const visible=action==="tend pan"?"pan":action==="wipe stove"?"mess":undefined;
  if ((spec.age ?? 18)>=13) {
    if (action) add({verb:"use",params:{thing:"stove",action},goal:action,drive:"duty",finish:true});
    else if (odor && !w.fixed(id) && w.zoneOf(id)!=="kitchen" && exits.includes("kitchen"))
      add({verb:"go",params:{to:"kitchen"},goal:"check stove",drive:"duty",finish:false});
  }
  return {...(visible && {visible}),...(odor && {smell:odor.strength,at:odor.at})};
}
export function stoveScore(f:PersonalFacts,o:Option,add:(key:string,n:number)=>void) {
  const stove=f.stove;
  if (!stove || !["check stove","tend pan","wipe stove"].includes(o.goal)) return false;
  add("sense of duty",f.needs.duty*2+f.persona.diligence*2);
  if (stove.visible==="pan") add("unattended pan",9);
  if (stove.visible==="mess") add("mess on the stove",3);
  if (stove.smell) add("smell of hot food",stove.smell==="strong"?7:1);
  if (f.recent.some(a=>a.ok && a.goal==="meal" && a.key.startsWith("use/") && f.now-a.at<420))
    add("I was cooking",3);
  if (f.busy && !stove.visible) add("occupied",-1.5);
  return true;
}
