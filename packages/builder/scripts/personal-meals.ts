import { checkpoint } from "./personal-checkpoint.ts";
import type { PriorDay } from "./personal-history.ts";
import { shiftFood, portableMeal } from "./society-packed.ts";
import { canPrepare } from "./society-servings.ts";
import { relationTo } from "./personal-expression.ts";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import type { World } from "./society-world.ts";
import type { Option, PersonalFacts } from "./personal-types.ts";

export function meals(spec:AgentMindSpec, draw:(tag:string)=>number) {
  const {id}=spec;
  const breakfast=spec.meals?.find(m=>m.kind==="breakfast")?.start ?? 480;
  const dinner=spec.meals?.find(m=>m.kind==="dinner")?.start ?? 1200;
  const usual=[breakfast,Math.round((breakfast+dinner)/2)-35,dinner].map((t,i)=>t+Math.round(30*draw("meal/"+i))-15);
  let prior=-Infinity,asked=-Infinity,called=-Infinity, invited=-Infinity;
  let request:{speaker:string;at:number;source:string}|undefined;
  function remember(o:Option,now:number) {
    if (o.speech?.fact==="something to eat") asked=now;
    if (o.speech?.fact==="Food is ready") {called=now;request=undefined;}
  }
  function options(w:World,view:WorldView,menu:ReturnType<World["targets"]>,legal:Option[],add:(o:Option)=>void,
    hunger:number,near:PersonalFacts["inEarshot"],departing:boolean,plate:boolean,smell:boolean,project:boolean,history?:PriorDay) {
    const me=w.of(id),now=w.seconds(),place=w.placeOf(id),zone=w.zoneOf(id);
    const home=place?.kind==="home" && place.id===spec.home;
    const finished=(act:string)=>me.finished?.get(act) ?? -Infinity;
    if (history && prior===-Infinity) prior=now-60*((view.day ?? 0)*1440+view.minute-history.lastMealMin);
    const eaten=Math.max(prior,finished("eat")), since=now-eaten;
    const prep=Math.max(finished("cook"),finished("get snack"),finished("heat food"));
    const ownPlate=plate && prep>eaten && now-prep<1200;
    const child=(spec.age ?? 18)<13;
    for (const l of me.heard) {
      if (!l.called || l.toward || l.band!=="clear" || l.untilSec===undefined || l.untilSec>now || now-l.untilSec>50) continue;
      if (/^Food is ready[.!]/i.test(l.text)) invited=l.untilSec;
      const who=near.find(n=>w.nameOf(n.id)===l.speaker);
      if (who && l.untilSec>called && relationTo(spec,who.id)==="child" && /^Can we eat\?/i.test(l.text))
        request={speaker:who.id,at:l.untilSec,source:l.line};
    }
    if (request && now-request.at>900) request=undefined;
    const hour=usual.find(t=>view.minute>=t && view.minute<t+50);
    const signal=now-invited<120 || smell;
    const full=since<(2.35+.55*draw("satiety"))*3600;
    const soon=usual.some(t=>t>view.minute && t-view.minute<135);
    const appetite=!full && (hunger>(soon ? .97 : .8+.08*draw("hunger threshold")) || (hour!==undefined && hunger>.13) || (signal && hunger>.3) || ownPlate);
    const sought=finished("eat")!==-Infinity && !appetite;
    const help=home && !!request;
    const shift=shiftFood(w,spec,view.minute);
    const portions=me.items.filter(i=>portableMeal(i,w.changes.burn)).reduce((sum,i)=>sum+i.count,0);
    const pack=home && !!shift && shift.start-view.minute<=45 && shift.start-view.minute>=2 && portions<shift.portions;
    const kitchen=home && menu.fields["go.to"]?.includes("kitchen");
    const uses=menu.dependent?.["use.action"]?.options ?? {};
    const act=(goal:string,thing:string,action:string,requiresSec:number,motive:string,drive:Option["drive"]="hunger")=>
      add({verb:"use",params:{thing,action},goal,drive,finish:true,requiresSec,motive});
    const look=(goal:string,motive:string)=>add({verb:"go",params:{to:"kitchen"},goal,drive:"hunger",finish:false,motive});
    const speaking=(listener:string,fact:string,kind:"ask"|"tell")=>add({verb:"say",params:{to:"@"+w.handles.get(listener),...(!near.some(n=>n.id===listener) && {volume:"shout"})},
      goal:kind,drive:"company",finish:true,speech:{listener,fact,act:kind,topic:"food"}});
    const reason=help?"my child asked for food":signal?"food nearby":hour!==undefined?"my usual meal time":"look for food";
    const busy=w.activeTasks.has(id);
    const fetch=home && zone==="kitchen" && canPrepare(w,id,"get snack");
    const cook=!busy && home && !child && !plate && (help || appetite && (hour!==undefined && hour!==usual[0] || project || !fetch))
      && uses.stove?.includes("cook") && canPrepare(w,id,"cook")!==false;
    for (let i=legal.length-1;i>=0;i--) {
      const o=legal[i]!;
      if (request && o.goal==="answer" && o.speech && o.speech.source===request.source) {
        o.speech.fact=plate?"Food is ready":"let me check";
      }
      const bag=o.params.thing==="packed lunch" || w.changes.burn && o.goal==="eat" && me.items.some(i=>i.label===o.params.thing && portableMeal(i,true));
      const bareTable=o.params.action==="eat" && o.params.thing==="table" && !plate && w.shelf?.(id);
      if (o.goal==="meal" && (sought || child || appetite || help || !project || prep>now-3600)
        || o.goal==="eat" && !o.motive?.startsWith("resume my ") && (bareTable || full || sought || cook || (bag && (home || !appetite || w.changes.burn && place && w.shopFloor(place) && !w.isStaff(id,place)))))
        legal.splice(i,1);
      else if (o.goal==="eat" && appetite && !o.motive) o.motive=reason;
    }
    if (!busy && !departing) {
      if (pack) {
        if (kitchen) look("pack","my long shift");
        else if (uses.fridge?.includes("pack lunch") && canPrepare(w,id,"pack lunch")) act("pack","fridge","pack lunch",60,"my long shift","duty");
      }
      if ((appetite || help) && kitchen) look("eat",reason);
      if (cook) {
        const two=!!request && appetite && canPrepare(w,id,"cook 2 portions");
        act("meal","stove",two?"cook 2 portions":"cook",two?210:180,reason,"duty");
      } else if ((appetite || help) && fetch && !plate && uses.fridge?.includes("get snack") && !legal.some(o=>o.goal==="eat")) {
        act("eat","fridge","get snack",45,reason);
      }
      if (home && child && appetite && !plate && now-asked>3600) {
        const parent=near.find(n=>relationTo(spec,n.id)==="parent");
        if (parent) speaking(parent.id,"something to eat","ask");
      }
      if (plate && help && request && !legal.some(o=>o.speech?.source===request!.source))
        speaking(request.speaker,"Food is ready","tell");
    }
    return {appetite,full,...(soon && {soon}),...(hour!==undefined && {hour}),...(signal && {signal}),...(request && {request}),...(pack && {pack}),portions};
  }
  return {options, clock:checkpoint({},()=>({prior,asked,called,invited,request}),state=>{({prior,asked,called,invited,request}=state);}),remember};
}

export function mealScore(f:PersonalFacts,o:Option,add:(name:string,points:number)=>void) {
  if (!f.meal) return;
  if (o.goal==="pack") add("pack before leaving for work",8);
  if (o.speech?.fact==="something to eat" || o.speech?.fact==="Food is ready") add("a meal for a child",9);
  if (o.goal==="eat" || o.goal==="meal") {
    if (f.meal.request) add("heard a child ask for food",7);
    if (f.meal.appetite) add("ready for a meal",5);
    if (o.params.thing==="packed lunch" || f.meal.portions && o.params.action==="eat" && o.params.thing!=="table") add("take a meal break",4);
  }
}
