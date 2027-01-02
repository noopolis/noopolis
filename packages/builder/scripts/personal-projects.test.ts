import { expect,test } from "vitest";
import { projectClauses } from "./personal-projects.ts";

const read = (goal:string,name="Fran Diaz") => projectClauses({id:"test",name,goal}).map(c=>c.activity);
test("owner, object and third-party subjects have different roles",()=>{
  expect(read("She will bake a pie for Lou.")).toEqual(["meal"]);
  expect(read("Fran Diaz will bake his pie.")).toEqual(["meal"]);
  expect(read("Fran bakes the pie she promised Sid.")).toEqual(["meal"]);
  expect(read("Fran bakes a pie.","Sid Kim")).toEqual([]);
  expect(read("Her cousin bakes the pie.")).toEqual([]);
  expect(read("Fran needs her cousin to bake a pie.")).toEqual([]);
  expect(read("Tell him to bake bread and sew a bag.")).toEqual([]);
  expect(read("Her goal is to bake bread.")).toEqual(["meal"]);
  expect(read("He wants to bake a pie, and write a note.")).toEqual(["meal","writing"]);
});
test("one person can mention a separate person's activity and still have their own",()=>{
  expect(read("Sid sews a bag. Fran plans to type the description.")).toEqual(["laptop"]);
  expect(read("He will not sew. She wants someone else to type it.")).toEqual([]);
  expect(read("Wait for Lou to play cello. She checks her bank balance.")).toEqual(["budget"]);
});
test("a projected material need does not manufacture stock or infer it from any miniature",()=>{
  expect(read("Assemble a cardboard arch for the exhibition.")).toEqual(["cut"]);
  expect(read("Assemble a bronze statue.")).toEqual([]);
  expect(read("Assemble a miniature bridge.")).toEqual([undefined]);
  const goal="Assemble a miniature bridge.";
  const box={kind:"tool" as const,id:"crate",label:"cardboard box",count:1};
  expect(projectClauses({goal,id:"owner",items:[box]})[0]?.activity).toBe("cut");
  expect(projectClauses({goal,id:"owner",items:[{...box,count:0}]})[0]?.activity).toBeUndefined();
});
test("conjunctions can join descriptions, lists, and separate acts",()=>{
  expect(read("Keep his household healthy and solvent.")).toEqual(["budget"]);
  expect(read("Buy socks and pencils and sew a bag.")).toEqual(["shopping","sewing"]);
  expect(read("Buy food and Sid plans to write a note.")).toEqual(["shopping"]);
  expect(read("Sid sews a bag and Fran will bake a pie.")).toEqual(["meal"]);
  expect(read("Ask Sid to buy supplies and bake bread.")).toEqual([]);
});
