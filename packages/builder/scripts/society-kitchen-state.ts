import type { Dish } from "./society-dishes.ts";
import type { HomeTask } from "./society-task-state.ts";

type Sound = { place:string; at:number; strength:"clear"|"muffled" };

export function clickNote(strength:Sound["strength"]) {
  return strength==="clear"?"The kettle clicked in the kitchen.":"A muffled click from the kitchen.";
}

// State of unattended appliances and individual sensory receipts.
// No claim on who should answer, go to the kitchen or take a serving.
export function kitchenState() {
  const heating=new Map<string,HomeTask>();
  const heard=new Map<string,Sound>();
  const scents=new Map<string,{strength:"faint"|"strong";place:string;at:number}>();
  const pans=new Map<string,{task:HomeTask; left:number;due:number;spill:number;mess:boolean;
    noticed:Map<string,string>;settle?:(completed:boolean,discarded:boolean)=>void}>();
  const dishes=new Map<string,Dish[]>();
  function recent(id:string,place:string|undefined,now:number) {
    const sound=heard.get(id);
    if (sound && sound.place===place && now-sound.at<=24) return sound;
  }
  function notes(id:string,place:string|undefined,now:number,other:string[]) {
    const sound=recent(id,place,now);
    return sound ? [...other,clickNote(sound.strength)] : other;
  }
  function reset() {
    for (const pan of pans.values()) pan.settle?.(false,false);
    heating.clear(); heard.clear(); pans.clear(); scents.clear(); dishes.clear();
  }
  return {heating,heard,recent,notes,scents,pans,dishes,reset};
}
