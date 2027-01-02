import type { Item } from "@noopolis/model";
import type { createPantrySystem, HouseholdStock } from "./society-pantry.ts";
import { loadAppliances, saveAppliances } from "./society-kitchen-morning.ts";
import type { World } from "./society-world.ts";
import { madeAt, madeTime } from "./society-food-age.ts";

type Pantry = Pick<ReturnType<typeof createPantrySystem>,"households"|"restoreHousehold"|"settle">;
type Site = {owner:string} | {place:string;spot?:string};
export interface MadeStock {
  kettles: ReturnType<World["homeProps"]["savedDrinks"]>;
  households: HouseholdStock[];
  appliances?:ReturnType<typeof saveAppliances>;
  dishes?: [string,import("./society-dishes.ts").Dish[]][];
  items: (Item & Site & {madeSec:number;index?:number})[];
}

/** Only generated servings have a preparation time. A held-out serving
 * remains in its owner's hand until collected. Never copy an offer. */
export function saveFood(w:World,pantry:Pantry):MadeStock {
  const items:MadeStock["items"]=[];
  function save(item:Item,site:Site,index:number) {
    const madeSec=madeTime(item);
    if(madeSec!==undefined) items.push({...item,...site,madeSec,index});
  }
  for(const [owner,person] of w.state) person.items.forEach((item,index)=>save(item,{owner},index));
  w.left.forEach(({item,place,spot},index)=>save(item,{place,...(spot && {spot})},index));
  return {appliances:saveAppliances(w),kettles:w.homeProps.savedDrinks(),households:pantry.households(),items,dishes:structuredClone([...w.kitchen.dishes])};
}

export function loadFood(w:World,pantry:Pantry,food:MadeStock,startMinute:number) {
  function check(seconds:number) {
    if(!Number.isFinite(seconds) || seconds<0 || seconds>=startMinute*60) throw Error("Invalid morning food time.");
  }
  for(const {place,...drink} of food.kettles) {
    check(drink.minute*60);
    w.homeProps.restoreDrink(place,drink);
  }
  for(const [place,dishes] of food.dishes ?? []) w.kitchen.dishes.set(place,structuredClone(dishes));
  for(const row of food.households) {
    for(const portion of row.prepared) check(portion.madeSec);
    pantry.restoreHousehold(row);
  }
  if(food.appliances) loadAppliances(w,food.appliances,pantry.settle);
  for(const row of food.items) {
    const {id,label,use,kind,count,madeSec}=row;
    check(madeSec);
    const item=madeAt({id,label,kind,count,...(use && {use})},madeSec);
    if("owner" in row) {
      const held=w.of(row.owner).items;
      held.splice(row.index ?? held.length,0,item);
    } else w.left.splice(row.index ?? w.left.length,0,{place:row.place,spot:row.spot,openingItem:id,item});
  }
}
