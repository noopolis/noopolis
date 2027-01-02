import type { PrivateMorning } from "./personal-morning-types.ts";
import type { HomeTask } from "./society-task-state.ts";
import type { World } from "./society-world.ts";
import { isPlate } from "./society-servings.ts";
import { packed } from "./society-packed.ts";

/** Old morning records carried only equipment in use. New ones have the opening stock already.
 * Try the whole task against the scene, then undo the moves if it cannot continue. */
export function carryEquipment(w:World, person:PrivateMorning, work:HomeTask,legacy:boolean) {
  const me=w.of(person.id), original=me.items, stock=w.left;
  const moved:{itemId:string;item:string;count:number;place:string;spot?:string}[]=[];
  for(const item of person.inHand) {
    if(item.id!==work.toolId && item.id!==work.materialId) continue;
    if([...w.state.values()].some(owner=>owner.items.some(held=>held.id===item.id))) continue;
    const entry=legacy && w.left.find(e=>e.openingItem===item.id && e.item.id===item.id && e.item.label===item.label);
    if(entry) {
      w.left=w.left.filter(e=>e!==entry);
      me.items=[...me.items,entry.item];
      moved.push({itemId:item.id,item:item.label,count:entry.item.count,place:entry.place,...(entry.spot && {spot:entry.spot})});
    } else if(work.action==="eat" && (isPlate(item) || packed(item)) && !w.left.some(e=>e.item.id===item.id)) {
      // Only the one serving being eaten, no extra portions in the same hand.
      me.items=[...me.items,{...item,count:1}];
    }
  }
  return {moved,undo(){me.items=original;w.left=stock;}};
}
