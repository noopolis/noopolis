import { checkpoint } from "./personal-checkpoint.ts";
import { STAFF_ROOM } from "./society-staff-room.ts";
import type { Option, PersonalFacts, Persona } from "./personal-types.ts";
import type { World } from "./society-world.ts";

export function workBreak(id:string,p:Persona) {
  let asked=-Infinity;
  function options(w:World,menu:ReturnType<World["targets"]>,care:NonNullable<PersonalFacts["care"]>,
    near:PersonalFacts["inEarshot"],legal:Option[],add:(o:Option)=>void,departing:boolean) {
    const place=w.placeOf(id),now=w.seconds();
    if (!place || !["work","shop"].includes(place.kind)) return;
    const rooms=w.staffRooms,visit=rooms.visits.get(id);
    const busy=w.activeTasks.has(id);
    const need=care.bladder>.79,water=care.thirst>.53;
    if (visit && rooms.back(id)) {
      // Only local fixtures and the way back. Nobody at the counter is visible here.
      for (let i=legal.length-1;i>=0;i--) if (legal[i]!.verb!=="wait") legal.splice(i,1);
      if (busy) return;
      const use=(thing:string,action:string,goal:string,motive:string,requiresSec:number)=>
        add({verb:"use",params:{thing,action},goal,drive:"comfort",finish:true,motive,requiresSec});
      if (visit.inside && need) use("toilet","use toilet","toilet","need the toilet",120);
      else if (visit.inside && care.hands) use("sink","wash hands","wash","wash after the toilet",30);
      else if (visit.inside && water) use("tap","drink water","water","thirsty",22);
      else add({verb:"go",params:{to:visit.from},goal:"return from break",drive:"duty",finish:true,
        motive:visit.closed?"met a closed door":"finished my break"});
      return;
    }
    const knows=menu.fields["go.to"]?.includes(STAFF_ROOM);
    for (const o of legal) {
      const s=o.speech;
      if (s?.topic!=="washroom" || s.act!=="answer") continue;
      const possible=knows && rooms.fixtures.get(place.id)?.workers.has(id) && !departing;
      const willing=p.sociability+.5*p.openness-(busy ? .3 : 0)>.42;
      s.fact=possible && willing ? "directions" : "decline";
    }
    if (busy || departing || (!need && !water) || now<(rooms.retry.get(id) ?? 0)) return;
    if (knows) {
      add({verb:"go",params:{to:STAFF_ROOM},goal:need?"toilet":"water",drive:"comfort",finish:false,
        motive:need?"need the toilet":"water at the back"});
    } else if (need && now-asked>1800) {
      // Ask someone visibly working here. The question doesn't presume a room exists.
      const staff=near.find(n=>w.isStaff(n.id,place) && w.nextTo(id,n.id));
      if (staff) add({verb:"say",params:{to:"@"+w.handles.get(staff.id)},goal:"ask",drive:"company",finish:true,
        motive:"need the toilet",speech:{act:"ask",listener:staff.id,topic:"washroom"}});
    }
  }
  return {options,clock:checkpoint({},()=>asked,state=>{asked=state;}),remember(o:Option,now:number) {
    if (o.speech?.topic==="washroom" && o.speech.act==="ask") asked=now;
  }};
}
