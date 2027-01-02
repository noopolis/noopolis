import { expect,test } from "vitest";
import { nextPaymentNumber, openingOf, tillOf } from "@noopolis/model";
import { setup } from "./society-autonomy-fixture.ts";
import { abandonBasket, collectHold, payBasketAtTill, pickShelfItem, reserveItemFor } from "./society-shop-browse.ts";
import { createWorld, worldPlace } from "./society-world.ts";
import { restoreWallets } from "./society-wallets.ts";
import { saveMarket, type MarketStock } from "./society-market-morning.ts";

async function open(market?:MarketStock) {
  const {agents,view}=setup();
  const place=worldPlace({id:"shop",name:"Corner market",kind:"shop"});
  const shopper=agents.find(a=>a.id==="nico")!;
  shopper.items=[{id:"bills",kind:"money",count:600,label:"cash"}];
  shopper.bank={balance:20,creditLimit:0};
  const w=createWorld({agents,places:[place],view,packages:["banking"],seed:"test",wake(){},...(market && {market})});
  await restoreWallets(undefined,w,"test",market?.nextPayment);
  w.settle(new Map());
  const shop=w.shopFloor(place)!;
  const bakery=shop.sections.find(s=>s.id==="bakery")!;
  return {w,shop,bakery,place};
}

test("every amount and item survives the cut, including the other side of a cash purchase",async()=>{
  const {w,shop,bakery,place}=await open();
  w.of("nico").spot="checkout";
  expect(pickShelfItem(shop,"nico",bakery,"fresh bread",570).ok).toBe(true);
  expect(payBasketAtTill(w,"nico",place,shop,"cash",()=>{})).toContain("Paid");
  expect(w.of("nico").items.find(i=>i.id==="bills")?.count).toBe(515);
  const till=tillOf("shop");
  expect(w.accounts.get(till)?.balance).toBe(85);
  expect(pickShelfItem(shop,"nico",bakery,"fresh bread",580).ok).toBe(true);
  expect(reserveItemFor(shop,"fresh bread","Nico",undefined,"nico",580).ok).toBe(true);
  expect(collectHold(shop,"nico","Nico").ok).toBe(true);
  w.left.push({place:"shop",spot:"counter",pile:true,item:{id:"lot",kind:"goods",label:"bread",count:3}});
  const snap=JSON.parse(JSON.stringify(saveMarket(w)));
  const after=await open(snap);
  expect(saveMarket(after.w)).toEqual(snap);
  expect(openingOf(after.w.record)?.accounts.get(till)).toEqual(w.accounts.get(till));
  expect(nextPaymentNumber(after.w.record)).toBe(nextPaymentNumber(w.record));
  expect(after.w.newId("bread")).toEqual(w.newId("bread"));
  expect(after.w.record.some(e=>e.kind==="bank" || e.kind==="pick")).toBe(false);
  const item=after.bakery.items.find(i=>i.id==="bread-fresh")!;
  const left=item.stock;
  abandonBasket(after.shop,"nico");
  expect(item.stock).toBe(left+1);
  expect(after.shop.holds[0]?.collected).toBe(false);
  expect(snap.shops[0].holds[0].collected).toBe(true);
  expect((await open()).w.of("nico").items[0]?.count).toBe(600);
});
