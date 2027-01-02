import { type GroceryPoint } from "@noopolis/model";
import type { DecisionTargets } from "./chat-decision.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { AgentState } from "./society-world-types.ts";

export const STAFF_ROOM="staff bathroom";
export const DIRECTIONS="You can use the washroom through the door at the back.";
export const CLOSED="back hallway";
export const stations:Record<string,{action:string;seconds:number}>={
  toilet:{action:"use toilet",seconds:120},tap:{action:"drink water",seconds:22},sink:{action:"wash hands",seconds:30},
};
export interface StaffRoom {
  place:string;
  xy:GroceryPoint;
  workers:ReadonlySet<string>;
}
export interface Visit {place:string;from:string;position:GroceryPoint;inside:boolean;closed:boolean}

/** Some workers live at the post and have no second address or departure. */
export function basedAtPost(spec:AgentMindSpec,site:{id:string;kind:string}) {
  return site.kind==="work" && spec.home===site.id && (!!spec.stationary || !spec.day?.length);
}

export function staffRooms(agents:readonly AgentMindSpec[],places:readonly {id:string;kind:string;setup:{staff:readonly string[];space:string}}[],rules:number) {
  const fixtures=new Map<string,StaffRoom>();
  const visits=new Map<string,Visit>(), learned=new Map<string,Set<string>>();
  const retry=new Map<string,number>();
  if (rules>=17) for (const p of places) {
    if (p.setup.space!=="room" || p.kind!=="shop" && p.kind!=="work") continue;
    const workers=new Set(p.setup.staff.filter(id=>!agents.some(a=>a.id===id && a.stationary)));
    let long=false;
    for (const a of agents) {
      if (a.stationary) continue;
      if (basedAtPost(a,p)) {workers.add(a.id);long=true;}
      if (!workers.has(a.id)) continue;
      const legs=[...a.day ?? []].sort((a,b)=>a.at-b.at);
      if (legs.some((l,i)=>l.to===p.id && (legs[i+1]?.at ?? l.at)-l.at>=240)) long=true;
    }
    if (long) fixtures.set(p.id,{place:p.id,xy:[0,12],workers});
  }
  function knows(id:string,place:string,me:AgentState,now:number) {
    const fixture=fixtures.get(place);
    if (!fixture || me.outside) return false;
    if (fixture.workers.has(id) || learned.get(id)?.has(place)) return true;
    const directed=me.heard.some(l=>l.place===place && l.band==="clear" && l.called && !l.toward
      && l.untilSec!==undefined && l.untilSec<=now && l.text===DIRECTIONS
      && agents.some(a=>a.name===l.speaker && fixture.workers.has(a.id)));
    if (directed) learned.set(id,new Set([...(learned.get(id) ?? []),place]));
    return directed;
  }
  function back(id:string) {const v=visits.get(id);return v?.inside?STAFF_ROOM:v?.closed?CLOSED:undefined;}
  function menu(id:string):DecisionTargets|undefined {
    const v=visits.get(id);
    if (!v || !back(id)) return;
    const options=v.inside ? Object.fromEntries(Object.entries(stations).map(([label,s])=>[label,[s.action]])) : {};
    return {fields:{"go.to":[v.from],"use.thing":Object.keys(options)},dependent:{"use.action":{on:"thing",options}},unavailable:["hand","take","leave"]};
  }
  return {fixtures,visits,retry,knows,back,menu,
    reset(){visits.clear();learned.clear();retry.clear();}};
}
