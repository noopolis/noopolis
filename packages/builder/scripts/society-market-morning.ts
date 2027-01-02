import { isBrowseableShop, createShopFloor, type ShopPlaceLike } from "./society-shop-browse.ts";
import { nextPaymentNumber, type Account, type Item } from "@noopolis/model";
import type { AgentState, Left, Making, WorldEntry } from "./society-world-types.ts";
import type { BasketItem, ShopFloor, ShopHold } from "./society-shop-types.ts";
import { madeTime } from "./society-food-age.ts";

interface ShopStock {
  place:string;
  shelves:{id:string;stock:number;back:number}[];
  holds:(Omit<ShopHold,"item"> & {item:string})[];
  baskets:{owner:string;goods:(Omit<BasketItem,"item"|"hold"> & {item:string;hold?:string})[]}[];
}

export interface MarketStock {
  shops:ShopStock[];
  accounts:[string,Account][];
  hands:{owner:string;items:Item[];clothes:AgentState["clothes"]}[];
  left:Left[];
  making:Making[];
  itemCount:number;
  nextPayment:number;
  counterPayments?:{agent:string;till:string;at:number;cash:boolean}[];
}

function savedShop(floor:ShopFloor):ShopStock {
  return {
    place:floor.placeId,
    shelves:floor.sections.flatMap(s=>s.items.map(({id,stock,back})=>({id,stock,back}))),
    holds:floor.holds.map(({item,...h})=>({...h,item:item.id})),
    baskets:[...floor.baskets].map(([owner,basket])=>({owner,goods:basket.map(({item,hold,...g})=>
      ({...g,item:item.id,...(hold && {hold:hold.id})}))})),
  };
}

/** A reservation and the basket it is in both refer to the real shelf.
 * Copying a product into either would lose returns to stock. */
export function restoreShop(floor:ShopFloor,saved:ShopStock) {
  const products=new Map(floor.sections.flatMap(s=>s.items.map(i=>[i.id,i] as const)));
  function product(id:string) {
    const item=products.get(id);
    if(!item) throw Error("Missing morning product "+id);
    return item;
  }
  for(const {id,stock,back} of saved.shelves) Object.assign(product(id),{stock,back});
  floor.holds=saved.holds.map(({item,...h})=>({...h,item:product(item)}));
  floor.baskets=new Map(saved.baskets.map(({owner,goods})=>[owner,goods.map(({item,hold,...g})=>{
    const ref=hold && floor.holds.find(h=>h.id===hold);
    if(hold && !ref) throw Error("Missing morning reservation "+hold);
    return {...g,item:product(item),...(ref && {hold:ref})};
  })]));
}

/** Generated servings have their own age and position in the kitchen record. */
export function saveMarket<T extends ShopPlaceLike>(w:{
  state:Map<string,AgentState>; accounts:Map<string,Account>; places:Map<string,T>;
  shopFloor(place:T):ShopFloor|undefined; left:Left[]; making:Making[]; itemCount:number; record:WorldEntry[];
  currentTick():number|undefined; seconds():number;
}):MarketStock {
  const shops:ShopStock[]=[];
  for(const place of w.places.values()) {
    const shop=w.shopFloor(place);
    if(shop) shops.push(savedShop(shop));
  }
  // At a counter a sale can settle after the clerk's last look. Preserve
  // just that tick for the next look. The money has already moved.
  const counterPayments:NonNullable<MarketStock["counterPayments"]>=[];
  for(let i=w.record.length-1;i>=0;i--){
    const e=w.record[i]!;
    if(e.tick!==w.currentTick()) break;
    if(e.kind==="bank" && e.to==="place" && !e.basketVersion && e.agent && typeof e.party==="string")
      counterPayments.push({agent:e.agent,till:e.party,at:w.seconds(),cash:e.from==="cash"});
  }
  const hands=[...w.state].map(([owner,{items,clothes}])=>({owner,items:items.filter(i=>madeTime(i)===undefined),clothes}));
  return structuredClone({shops,hands,...(counterPayments.length && {counterPayments}),nextPayment:nextPaymentNumber(w.record),accounts:[...w.accounts],itemCount:w.itemCount,
    left:w.left.filter(e=>madeTime(e.item)===undefined),making:w.making});
}

export function loadMarket(saved:MarketStock,state:Map<string,AgentState>,accounts:Map<string,Account>) {
  const {hands,accounts:balances,left,making}=structuredClone(saved);
  if(hands.length!==state.size || new Set(hands.map(a=>a.owner)).size!==state.size) throw Error("Invalid morning holdings.");
  for(const {owner,items,clothes} of hands) {
    const person=state.get(owner);
    if(!person) throw Error("Unknown morning owner "+owner);
    Object.assign(person,{items,clothes});
  }
  accounts.clear();
  for(const [id,account] of balances) accounts.set(id,account);
  // A transfer in the morning belongs to the earlier record. At the cut
  // the item simply stands on this surface.
  for(const e of left) if(e.transferId) { delete e.transferId; e.openingItem=e.item.id; }
  return {left,making};
}

export function shopLookup(shops:Map<string,ShopFloor>,reserves:()=>boolean,saved?:MarketStock) {
  return (place:ShopPlaceLike|undefined):ShopFloor|undefined=>{
    if(!place || !isBrowseableShop(place)) return;
    let floor=shops.get(place.id);
    if(floor) return floor;
    floor=createShopFloor(place,reserves());
    const kept=saved?.shops.find(s=>s.place===place.id);
    if(kept) restoreShop(floor,kept);
    shops.set(place.id,floor);
    return floor;
  };
}
