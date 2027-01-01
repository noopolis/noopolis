import { expect, test } from "vitest";
import { interests } from "./personal-interests.ts";
import type { AgentMindSpec } from "./society-bodies.ts";

const person = (role:string, goal:string, label:string): AgentMindSpec => ({
  id:role,name:role,body:"mechanical",rules:"deterministic",home:"boat",voice:false,role,goal,
  items:[{id:"kit",kind:"tool",label,count:1}],
});
test("projects need my own work, a direct goal or personal equipment", () => {
  const pilot = person("harbor pilot","Find out why Jo stopped drawing.","violin");
  const diver = person("pearl diver","I want to knit wool socks for my crew.","diving fins");
  const keeper = person("lighthouse keeper","Keep her drawing on track.","sketchbook");
  expect([...interests(pilot).keys()]).toEqual(["music"]);
  expect([...interests(diver).keys()]).toEqual(["sewing"]);
  expect(interests(keeper).get("drawing")).toBe("my equipment");
  expect(interests({...keeper,items:[]}).size).toBe(0);
  expect(interests({...keeper,items:[],goal:"Keep Mina's drawing on track."}).size).toBe(0);
  expect(interests({...keeper,items:[],goal:"I want to draw maps."}).has("drawing")).toBe(true);
});
