import type { Item } from "@noopolis/model";
import { isGroceryItem } from "./society-home-rooms.ts";
import { portableStock } from "./society-portable.ts";
import type { AgentState, Left } from "./society-world-types.ts";

type Site = {owner:string} | {place:string;spot?:string};
export interface PortableMove { id:string; from:Site; to:Site }
type Room = { left:Left[]; state:ReadonlyMap<string,AgentState> };
type Copy = {item:Item; site:Site};

function unique({left,state}:Room) {
  const copies=new Map<string,Copy|null>();
  function note(item:Item,site:Site,pile=false) {
    // Match only authored, single physical copies. Shelves, counted piles,
    // sales, cash, tickets for payment and edible stock have their own rules.
    const allowed=!pile && item.count===1 && (item.kind==="tool" || item.kind==="goods")
      && !item.delivery && item.use!=="eat" && item.use!=="drink" && !isGroceryItem(item);
    copies.set(item.id,allowed && !copies.has(item.id) ? {item,site} : null);
  }
  for(const [owner,person] of state) for(const item of person.items) note(item,{owner});
  for(const {item,place,spot,pile} of left) note(item,{place,...(spot && {spot})},pile);
  return copies;
}
const same = (a:Site,b:Site) => "owner" in a
  ? "owner" in b && a.owner===b.owner
  : "place" in b && a.place===b.place && a.spot===b.spot;

/** Compare the initial inventory to the actual hands and surfaces at the cut.
 * A pending offer leaves the item in the giver's hand and carries no invitation. */
export function trackPortable(room:Room) {
  const initial=unique(room);
  return () => {
    const moves:PortableMove[]=[];
    for(const [id,copy] of unique(room)) {
      const was=initial.get(id);
      if(!was || !copy || was.item.label!==copy.item.label || was.item.kind!==copy.item.kind || same(was.site,copy.site)) continue;
      moves.push({id,from:was.site,to:copy.site});
    }
    return moves;
  };
}

/** Before logging the opening stock or any holdings, relocate the original
 * object. There is no new pickup, offer, payment or action at the cut. */
export function openingStock(left:Left[],state:Room["state"],moves?:readonly PortableMove[],restored=false) {
  if(!moves?.length) return portableStock(left,state);
  const copies=unique({left,state});
  const moved=moves.map(({id,from,to})=>{
    const copy=copies.get(id);
    if(!copy || !same(copy.site,restored ? to : from) || ("owner" in to && !state.has(to.owner)))
      throw Error("Invalid portable item in saved morning: "+id);
    copies.delete(id);
    const {item}=copy;
    if(restored) return {id,item:item.label,...to};
    if("owner" in from) {
      const prior=state.get(from.owner)!;
      prior.items=prior.items.filter(i=>i!==item);
    } else left.splice(left.findIndex(e=>e.item===item),1);
    if("owner" in to) state.get(to.owner)!.items.push(item);
    else left.push({...to,openingItem:id,item});
    return {id,item:item.label,...to};
  });
  const stock=portableStock(left,state);
  // A mask or key in hand may not be a work tool, but it still has to appear once.
  const recorded=new Set(stock.map(x=>x.id));
  return [...stock,...moved.filter(x=>!recorded.has(x.id))];
}
