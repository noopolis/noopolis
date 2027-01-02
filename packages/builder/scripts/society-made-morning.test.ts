import { checkpoint } from "./personal-checkpoint.ts";
import { collectMorning, restoreMorning, sealMorning } from "./personal-morning.ts";
import { reachCup } from "./society-cup.ts";
import { expect, test } from "vitest";
import { setup } from "./society-autonomy-fixture.ts";
import { createPantrySystem } from "./society-pantry.ts";
import { createTasks, finishKettle } from "./society-tasks.ts";
import { servings } from "./society-servings.ts";
import { loadFood, saveFood } from "./society-made-morning.ts";

function day(minute:number) {
  const pantry=createPantrySystem({homes:["flat"],seed:"morning",seconds:()=>minute*60});
  const {world,clock,view}=setup(undefined,()=>pantry.shelf);
  clock.minute=minute;
  view.simTimeSec=minute*60;
  world.of("lucia").spot="kitchen";
  return {world,pantry,clock};
}
function open(before:ReturnType<typeof day>) {
  const after=day(660);
  const food=JSON.parse(JSON.stringify(saveFood(before.world,before.pantry)));
  loadFood(after.world,after.pantry,food,660);
  return {...after,food};
}

test("Lucía's coffee keeps the three cups still in the pot and the original cooling time",()=>{
  const before=day(654);
  before.world.homeProps.record("flat","kettle","make coffee","Lucía",654,"task-8947");
  finishKettle(before.world,"lucia","flat","pour cup");
  const {world,clock,food}=open(before);
  expect(servings(world,"lucia")).toEqual([{kind:"drink",item:"coffee",portions:3}]);
  expect(world.of("lucia").items).toEqual(before.world.of("lucia").items);
  expect(food.kettles).toMatchObject([{place:"flat",id:"task-8947",minute:654,cups:3}]);
  expect(world.homeProps.kettleNote("flat",660)).toContain("6m ago");
  clock.minute=670;
  expect(servings(world,"lucia")).toEqual([]);
});

test("Nico's bag contains the lunch he packed earlier, without a second packing action",()=>{
  const before=day(416);
  const tasks=createTasks(before.world);
  tasks.start({agent:"nico",place:"shop",room:"",taskId:"task-138",action:"pack lunch",prop:"fridge",startedSec:24900,durationSec:60});
  tasks.advance(24960);
  expect(before.world.of("nico").items[0]?.id).toBe("lunch-task-138");
  const {world,food}=open(before);
  expect(world.of("nico").items).toEqual(before.world.of("nico").items);
  expect(food.items).toMatchObject([{owner:"nico",id:"lunch-task-138",count:1,madeSec:24960}]);
  expect(world.record.some(e=>e.kind==="used" || e.kind==="task_end")).toBe(false);
});

test("ready portions keep their age and order, with no second claim on a serving in use",()=>{
  const before=day(639), p=before.pantry;
  p.restock("flat",[{label:"vegetables",count:5,kind:"goods",id:"vegetables"}],{agent:"lucia",taskId:"unpack"});
  expect(p.reserve("flat","cook","pan",3)).toBeUndefined();
  p.settle("pan",true);
  expect(p.reserve("flat","eat","diner")).toBeUndefined();
  const ready=p.shelf.available("flat").find(r=>r.taskId==="meal")!;
  const plate=p.shelf.withdraw("flat","lucia",ready,1)!;
  before.world.left.push({place:"flat",spot:"table",item:plate});
  expect(p.shelf.available("flat").find(r=>r.taskId==="meal")!.item.count).toBe(1);
  const {world,pantry,food}=open(before);
  expect(food.households[0].prepared).toEqual([{id:plate.id,label:plate.label,madeSec:38340,taskId:"pan"}]);
  expect(world.left.find(e=>e.item.id===plate.id)).toMatchObject({place:"flat",spot:"table",item:plate});
  expect(pantry.shelf.available("flat")).toEqual(p.shelf.available("flat"));
  expect(pantry.stockOf("flat")).toEqual(p.stockOf("flat"));
  expect(pantry.claim("flat","eat","new")).toEqual({ingredient:"prepared"});
  pantry.settle("new",true);
  expect(pantry.shelf.available("flat").some(r=>r.taskId==="meal")).toBe(false);
  expect(()=>loadFood(world,pantry,{...food,items:[{...food.items[0],madeSec:-600}]},660)).toThrow("Invalid morning food time");
});

test("stock used by a meal and the last coffee is not available twice",()=>{
  const before=day(654), p=before.pantry;
  while(p.consume("flat","coffee")) { /* use it all */ }
  p.restock("flat",["bread"]);
  p.reserve("flat","eat","in progress");
  const {pantry}=open(before);
  p.settle("in progress",true);
  expect(pantry.stockOf("flat")).toEqual(p.stockOf("flat"));
  expect(pantry.shelf.enough("flat","make coffee",1)).toBe(false);
});

test("Lucía remembers her unfinished coffee at Rosa's without being able to drink it from home",()=>{
  const {world,pantry}=day(660);
  const c=checkpoint({},()=>({}),()=>{}), clocks=new Map([["lucia",c]]);
  const cup={id:"cup-9023/39286",label:"cup of coffee",place:"elsewhere",zone:"kitchen",left:4,total:5,at:39286};
  world.of("lucia").openCup=cup;
  const people=collectMorning(world,clocks,()=>undefined,()=>undefined);
  const key={format:"morning-1" as const,seed:"test",startMinute:660,scene:"flat",input:"test",rule:48};
  const morning=sealMorning(key,people,[],saveFood(world,pantry));
  const target=day(660).world;
  restoreMorning(target,clocks,morning,()=>{},()=>{});
  expect(target.of("lucia").openCup).toEqual(cup);
  expect(reachCup(cup,target.placeOf("lucia")?.id,target.zoneOf("lucia"))).toBe(false);
  expect(target.targets("lucia").dependent?.["use.action"]?.options[cup.label]).toBeUndefined();
});

test("the dishes from earlier meals can be washed after the cut without changing the saved morning",()=>{
  const before=day(554);
  const plate={what:"plate" as const,of:"lucia",room:"kitchen",at:33184};
  before.world.kitchen.dishes.set("flat",[plate]);
  const {world,food}=open(before);
  expect(world.kitchen.dishes.get("flat")).toEqual([plate]);
  world.kitchen.dishes.get("flat")!.pop();
  expect(food.dishes).toEqual([["flat",[plate]]]);
});
