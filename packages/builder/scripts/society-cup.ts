import { requiresBothHands } from "@noopolis/model";

/** Once the first sip claims a serving, the cup stays where it was put down.
 * Further sips move no more stock and never give a second caffeine dose. */
export interface OpenCup {
  id:string;
  label:string;
  place:string;
  zone:string;
  total:number;
  left:number;
  at:number;
}
export const isHotDrink = (label:string) => /^(?:cup of )?(?:tea|mate|coffee|hot water)$/i.test(label);
export function reachCup(cup:OpenCup, place:string|undefined, zone:string|undefined, task?:{prop:string;action:string}) {
  return cup.place===place && cup.zone===zone && cup.left>0 && (!task ||
    task.action!=="drink" && !requiresBothHands(task.prop,task.action) && !/shower|brush teeth/.test(task.action));
}
export function cupRecord(cup:OpenCup, alongside?:string) {
  return {cupId:cup.id,sipIndex:cup.total-cup.left,sipsLeft:cup.left,...(alongside && {alongside})};
}
