import type { WorkView } from "./society-jobs.ts";
import { resolveShopSection, shelfGestures } from "./society-shop-browse.ts";

/** Only this aisle and the basket in my own hands. These acts inspect goods,
 * never move them, charge an account or change what the next person sees. */
export function shoppingActs(w:WorkView,id:string) {
  const place=w.placeOf(id), me=w.of(id);
  if (!place || !me.spot || me.outside || w.isStaff(id,place)) return [];
  const floor=w.shopFloor(place), section=floor && resolveShopSection(floor,me.spot);
  if (!floor || !section) return [];
  if (section.id==="checkout") {
    const packs=floor.baskets.get(id)?.reduce((n,b)=>n+b.qty,0);
    return packs ? [{thing:"basket",action:"unload the basket",seconds:18+8*packs}] : [];
  }
  const visible=shelfGestures(section,w.minute());
  const choices=[{thing:"shelf",action:"search the shelves",seconds:20+4*visible.length}];
  const brands=new Map<string,number>();
  for (const {item} of visible) brands.set(item.category,(brands.get(item.category) ?? 0)+1);
  for (const [food,n] of brands) if (n>1)
    choices.push({thing:"shelf",action:"compare "+food+" labels",seconds:8+7*n});
  return choices;
}
