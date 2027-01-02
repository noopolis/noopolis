import { readyToEat } from "./society-food-age.ts";
import { basedAtPost } from "./society-staff-room.ts";
import type { Item } from "@noopolis/model";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { World } from "./society-world.ts";

export function packed(item: Item) {
  return item.use === "eat" && item.label === "packed lunch";
}
export function portableMeal(item:Item,fromShop:boolean) {
  return packed(item) || fromShop && item.use==="eat" && readyToEat(item);
}

export function unseenHome(w:Pick<World,"places">,spec:AgentMindSpec) {
  return w.places.get(spec.home)?.kind!=="home";
}

/** One declared opening serving from an offstage home. The morning already
 * includes it, even when the resident has finished it before the cut. */
export function broughtFromHome(w:World,spec:AgentMindSpec) {
  if(!unseenHome(w,spec) || w.of(spec.id).items.some(i=>portableMeal(i,true))
    || w.record.some(e=>e.kind==="personal-morning" || e.kind==="packed-meal" && e.agent===spec.id)) return;
  const item=packedLunch(spec.id,1);
  w.addItem(spec.id,item);
  w.log("packed-meal",{agent:spec.id,place:w.placeOf(spec.id)?.id,item:item.label,itemId:item.id,count:1,source:"home outside scene"});
}

export function packedLunch(id: string, count: number): Item {
  return { id: "lunch-" + id, label:"packed lunch", use:"eat", kind:"goods", count };
}

/** A scheduled post without a kitchen. Use the full shift, even when starting halfway through. */
export function shiftFood(w: World, spec: AgentMindSpec, minute: number) {
  const post = w.placeOf(spec.id);
  if (post && basedAtPost(spec,post)) return { place:post.id, start:0, portions:3 };
  const legs=[...spec.day ?? []].sort((a,b)=>a.at-b.at);
  for (const [i,leg] of legs.entries()) {
    const site=w.places.get(leg.to), end=legs[i+1]?.at;
    if (!site || site.kind==="home" || !w.isStaff(spec.id,site) || !end || end<=minute) continue;
    const length=end-leg.at;
    if (length>=360) return {place:site.id,start:leg.at,portions:Math.floor(length/360)};
  }
}

/** Only the first frame can supply an earlier packing trip, outside the recorded day. */
export function initialBag(w:World, spec:AgentMindSpec, minute:number) {
  if (w.changes.rules<12 || w.of(spec.id).items.some(packed)) return;
  const shift=shiftFood(w,spec,minute);
  if (!shift || shift.place!==w.placeOf(spec.id)?.id || minute<shift.start) return;
  const item=packedLunch(spec.id,shift.portions);
  w.addItem(spec.id,item);
  w.log("packed-meal",{agent:spec.id,place:shift.place,item:item.label,count:item.count,source:"already at post"});
}
