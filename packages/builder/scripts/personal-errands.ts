import { isBrowseableShop } from "./society-shop-browse.ts";
import { unseenHome } from "./society-packed.ts";
import { checkpoint } from "./personal-checkpoint.ts";
import { packageLabel } from "@noopolis/model";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { cannotGive } from "./society-carrying.ts";
import { isGroceryItem } from "./society-home-rooms.ts";
import type { Option, PersonalFacts } from "./personal-types.ts";
import type { World } from "./society-world.ts";

type Entry={food:string;forName?:string};
const names:Record<string,string>={
  milk:"dairy cold case", eggs:"dairy cold case", yogurt:"dairy cold case", butter:"dairy cold case",
  bread:"bakery", crackers:"bakery", vegetables:"produce", apples:"produce", potatoes:"produce", onions:"produce",
  flour:"aisle 2", oil:"aisle 2", pasta:"aisle 1", yerba:"aisle 1", coffee:"aisle 1", tea:"aisle 1", lentils:"aisle 1",
};
const words=new RegExp("\\b("+Object.keys(names).join("|")+")\\b","gi");
const matches=(item:string,food:string)=>food==="pasta" ? /noodles|spaghetti|pasta/i.test(item) : item.toLowerCase().split(/[^a-z]+/).includes(food);
const portable=["bread","yogurt","apples","crackers"];
const lower=(s:string)=>s.toLocaleLowerCase("en").normalize("NFC");

/** A quantity and recipient never come from the shelf or a neighbor's shopping plans. */
export function groceryList(goal:string) {
  const list:Entry[]=[];
  for (const phrase of goal.split(/[,;:.!\n]/)) {
    if (/\b(?:avoid|no|never|not|don't)\b/i.test(phrase)) continue;
    const items=phrase.match(words);
    if (!items) continue;
    const recipient=/\bfor (\p{Lu}[\p{L}'-]*)/u.exec(phrase)?.[1];
    for (const item of items) {
      const food=item.toLowerCase();
      if (!list.some(e=>e.food===food)) list.push({food,...(recipient && {forName:recipient})});
    }
  }
  return list;
}

export function errands(spec:AgentMindSpec,habit:string,draw:(name:string)=>number) {
  const {id}=spec;
  const usual=groceryList(spec.goal ?? "");
  let breakTrip=false, retryAfter=-Infinity, lastFood="", leftAt=0;
  const attempted=new Set<string>(),checked=new Map<string,number>(),presented=new Map<string,number>();
  const declined=new Set<string>();
  let visit:string|undefined,arrived=-Infinity,paid=false,latestReceipt:string|undefined,inspection:string|undefined;
  const preferred=habit==="mate" ? "yerba" : ["coffee","tea","milk"].includes(habit) ? habit : draw("staple")>.5?"bread":"eggs";
  function failed(o:Option) {
    if (o.goal==="pay" && o.params.action) declined.add(o.params.action);
  }
  function remember(o:Option,now:number) {
    if (o.verb==="go") arrived=now;
    if (o.goal==="food break") {leftAt=now;breakTrip=true;paid=false;declined.clear();attempted.clear();}
    if (o.goal==="back to post") {breakTrip=false;retryAfter=now+1800;}
    if (o.goal==="pay" && o.verb==="use") paid=true;
    if (o.goal==="eat" && o.params.thing) lastFood=portable.find(food=>matches(o.params.thing!,food)) ?? "";
    if (o.goal.startsWith("inspect/") && o.params.to) {
      checked.set(o.params.to,now);
      inspection=undefined;
    }
    if (o.goal==="deliver" && o.params.item) presented.set(o.params.item,now);
  }
  function options(w:World,view:WorldView,menu:ReturnType<World["targets"]>,legal:Option[],add:(o:Option)=>void,
    due:PersonalFacts["due"],canGive:(item:string,to:string)=>boolean,meal?:PersonalFacts["meal"],hunger=0) {
    const place=w.placeOf(id),me=w.of(id),now=w.seconds();
    if (w.changes.delivery && visit!==place?.id) {
      visit=place?.id;
      presented.clear();
    }
    if (!place || view.where(id).moving || w.activeTasks.has(id)) return;
    const floor=w.shopFloor(place),staff=w.isStaff(id,place);
    const uses=menu.dependent?.["use.action"]?.options ?? {},fields=menu.fields;
    const exits=fields["go.to"] ?? [],room=w.zoneOf(id) ?? me.spot;
    if (floor && staff) {
      const notice=me.tillNotices?.at(-1);
      if (notice && latestReceipt!==notice.payment) {
        latestReceipt=notice.payment;
        const product=notice.notice.split(" for ").at(-1) ?? "";
        const item=Object.keys(names).find(food=>matches(product,food));
        inspection=item && names[item];
      }
      for (let i=legal.length-1;i>=0;i--) {
        const o=legal[i]!,to=o.params.to;
        if (!o.goal.startsWith("inspect/") || !to) continue;
        if (to===inspection) o.motive="an item sold at my till";
        else if (now-(checked.get(to) ?? -Infinity)<(2+draw("check/"+to))*3600) legal.splice(i,1);
      }
      return {list:[],...(inspection && {inspection})};
    }
    const post=w.places.get(spec.home);
    if(w.changes.burn && meal && post && unseenHome(w,spec) && !spec.stationary) {
      if(!breakTrip && place===post && meal.appetite && !meal.portions && hunger>.48 && now>=retryAfter
        && me.items.some(i=>i.kind==="money" && i.count>=45 || /^(debit|credit) card$/i.test(i.label))) {
        const shop=[...w.places.values()].find(s=>exits.includes(s.name) && isBrowseableShop(s) && !w.isStaff(id,s));
        const serving=[...w.state.keys()].some(other=>other!==id && w.inSight(id,other) && !w.isStaff(other,place));
        if(shop && !serving) add({verb:"go",params:{to:shop.name},goal:"food break",drive:"hunger",finish:false,
          motive:"nothing left in my bag",why:[["hungry enough to leave the post",7*hunger],["duty at the post",-2]]});
      }
      if(breakTrip && floor && (paid || !floor.baskets.get(id)?.length && (declined.size || attempted.size>=portable.length))) {
        if(exits.includes(post.name)) add({verb:"go",params:{to:post.name},goal:"back to post",drive:"duty",
          motive:paid?"bring my meal back":"nothing I could buy",finish:true,why:[["back to work",9]]});
        return {list:[],paid};
      }
    }
    // A personal taste and the last meal guide the search. Actual products
    // and prices remain unknown until the shopper reaches the shelf.
    const taste=(food:string)=>draw("food/"+food)+draw("trip/"+leftAt+"/"+food)-(food===lastFood ? 1 : 0);
    const list:Entry[]=breakTrip ? portable.filter(food=>!attempted.has(food))
      .sort((a,b)=>taste(b)-taste(a)).slice(0,1).map(food=>({food})) : usual;
    const market=spec.day?.find(l=>{
      const site=w.places.get(l.to);
      return site?.kind==="shop" && !w.isStaff(id,site);
    });
    const shopping=!!market || !!floor && list.length>0;
    const inventory=me.items.filter(isGroceryItem);
    if (!shopping && !inventory.length) return;
    if (!list.length && shopping) list.push({food:preferred});
    const go=(to:string,goal:string,motive:string,finish=false)=>{
      if (exits.includes(to)) add({verb:"go",params:{to},goal,drive:"duty",motive,finish});
    };
    const use=(thing:string,action:string,goal:string,motive:string)=>{
      if (uses[thing]?.includes(action)) add({verb:"use",params:{thing,action},goal,drive:"duty",motive,finish:true});
    };
    if (place.kind==="home" && market && !paid && !me.finished?.has("write list") && list.length>1
      && market.at-view.minute>2 && market.at-view.minute<=60 && place.id===spec.home) {
      if (room!=="kitchen") go("kitchen","list","remember what to buy");
      else use("table","write list","list","remember what to buy");
    }
    if (floor && !staff && shopping) {
      const basket=floor.baskets.get(id) ?? [];
      if (basket.length) {
        for (let i=legal.length-1;i>=0;i--) if (legal[i]!.goal.startsWith("visit/")) legal.splice(i,1);
      }
      const need=paid || breakTrip && basket.length || declined.size || (due && due.seconds<75) ? [] : list.filter(e=>!basket.some(b=>matches(b.item.label,e.food)) && !inventory.some(i=>matches(i.label,e.food)));
      const here=need.filter(e=>names[e.food]===room && !attempted.has(e.food));
      const cash=me.items.find(i=>i.kind==="money" && i.label.toLowerCase()==="cash")?.count ?? 0;
      const total=basket.reduce((sum,b)=>sum+b.item.price*b.qty,0);
      const hasCard=me.items.some(i=>/^(debit|credit) card$/i.test(i.label));
      const looking=(thing:string,action:string,reason:string)=>{
        if (!w.changes.shopping || !uses[thing]?.includes(action) || (me.finished?.get(action) ?? -Infinity)>arrived) return false;
        use(thing,action,"basket",reason);
        return true;
      };
      if (here.length && looking("shelf","search the shelves","look for "+here.map(e=>e.food).join(" and ")))
        return {list,total,paid,unavailable:[...attempted]};
      let picking=false;
      for (const e of here) {
        // Price and brand are visible only here. No other aisle, back room or person's basket.
        const items=floor.sections.find(s=>s.name===room)?.items.filter(i=>
          fields["take.item"]?.includes(i.label) && matches(i.label,e.food) && (hasCard || total+i.price<=cash));
        if (items && items.length>1 && looking("shelf","compare "+e.food+" labels","choose between brands")) {
          picking=true;
          continue;
        }
        const item=items?.sort((a,b)=>a.price-b.price)[0];
        if (!item) {attempted.add(e.food);continue;}
        add({verb:"take",params:{item:item.label},goal:"basket",drive:"duty",motive:e.food+" on my list",finish:true});
        picking=true;
      }
      const next=need.find(e=>!attempted.has(e.food));
      if (!picking && next) go(names[next.food]!,"basket","look for "+next.food);
      else if (!picking && basket.length) {
        if (room!=="checkout") go("checkout","pay","my unpaid basket");
        else if (!looking("basket","unload the basket","get ready to pay")) {
          const method=uses["checkout till"]?.find(a=>a.startsWith("pay basket") && !declined.has(a) &&
            (a.endsWith("cash") ? cash>=total : cash<total || declined.has("pay basket in cash")));
          if (method) use("checkout till",method,"pay","my unpaid basket");
          else {
            const item=basket.at(-1)?.item.label;
            if (item && (menu.dependent?.["hand.to"]?.options[item] ?? fields["hand.to"])?.includes("shelf")) {
              add({verb:"hand",params:{item,to:"shelf"},goal:"return basket",drive:"duty",motive:"cannot pay for this basket",basis:"return",finish:true});
            }
          }
        }
      } else if (paid && due?.goal==="visit/"+spec.home && due.seconds>0 && due.seconds<3600) {
        const home=w.places.get(spec.home)?.name;
        if (home) go(home,due.goal,"finished shopping",true);
      }
      return {list,total,paid,unavailable:[...attempted]};
    }
    if (place.kind==="home" && inventory.length) {
      for (let i=legal.length-1;i>=0;i--) if (legal[i]!.goal==="unpack") legal.splice(i,1);
      // A second pack is a different object, not repetition. I can finish
      // receiving the groceries here before going to put the first one away.
      const offered=w.changes.delivery && legal.find(o=>o.goal==="accept" && o.params.item &&
        w.offers.some(a=>a.to===id && a.from===o.target && isGroceryItem(a.item) && packageLabel(a.item)===o.params.item));
      if (offered) {
        offered.motive="another grocery offered to me";
        return {list,paid};
      }
      let reserved=false,deliverHere=false;
      for (const item of inventory) {
        const name=item.delivery?.name ?? list.find(e=>matches(item.label,e.food))?.forName;
        if (!name) continue;
        const contacts=[...w.handles.keys()].filter(a=>a!==id && [w.nameOf(a),w.nameOf(a).split(" ")[0]!].some(n=>lower(n)===lower(name)));
        const recipient=item.delivery?.agent ?? (contacts.length===1 ? contacts[0] : undefined);
        if (!recipient || recipient===id) continue;
        const destination=spec.day?.find(l=>lower(w.places.get(l.to)?.name ?? "").includes(lower(name)))?.to;
        const away=destination && destination!==spec.home;
        const label=packageLabel(item);
        if (away) reserved=true;
        if (away && destination!==place.id) continue;
        if (w.changes.delivery && presented.has(label)) {
          // A new visit can justify another try. Waiting at the same door cannot.
          reserved=true;
          continue;
        } else if (!w.changes.delivery && now-(presented.get(label) ?? -Infinity)<90) continue;
        if (w.offers.some(o=>o.from===id && o.item.id===item.id)) continue;
        if (canGive(label,recipient)) {
          add({verb:"hand",params:{item:label,to:"@"+w.handles.get(recipient)},goal:"deliver",drive:"duty",
            target:recipient,motive:"brought for "+name,basis:"delivery",finish:true});
          deliverHere=true;
        } else if (away) {
          deliverHere=true;
          if (room!=="kitchen") go("kitchen","deliver","put shopping on the kitchen table");
          else if (!cannotGive(me,item,1) && (menu.dependent?.["hand.to"]?.options[label] ?? fields["hand.to"])?.includes("table"))
            add({verb:"hand",params:{to:"table",item:label},goal:"deliver",drive:"duty",motive:"leave groceries for "+name,basis:"delivery",finish:true});
        }
      }
      if (!reserved && !deliverHere && place.id===spec.home) {
        if (room!=="kitchen") go("kitchen","unpack","put away my groceries");
        else use("table","unpack groceries","unpack","put away my groceries");
      }
    }
    return {list,paid};
  }
  return {options,remember,failed,clock:checkpoint({attempted,checked,presented,declined},
    ()=>({visit,arrived,paid,latestReceipt,inspection,...(breakTrip && {breakTrip,leftAt}),...(lastFood && {lastFood}),...(retryAfter>0 && {retryAfter})}),state=>{({visit,arrived,paid,latestReceipt,inspection,breakTrip=false,retryAfter=-Infinity,lastFood="",leftAt=0}=state);})};
}

export function errandScore(f:PersonalFacts,o:Option,add:(name:string,points:number)=>void) {
  if (!f.errand) return;
  if (["basket","pay","unpack","deliver"].includes(o.goal)) add("finish this errand",5);
  if (o.motive==="finished shopping") add("groceries to carry home",14);
  if (o.motive==="an item sold at my till") add("check after a sale",4);
}
