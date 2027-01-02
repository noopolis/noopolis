import { readFileSync } from "node:fs";
import { test, expect, vi } from "vitest";
import { checkedGoals, examples, initialGoals, recognize } from "./personal-goals.ts";

// Quantized reference sentences only. No person, private input, network or embedding service.
const frozen = JSON.parse(readFileSync(new URL("./personal-goals.fixture.json",import.meta.url),"utf8")) as Record<string,string>;
function vector(text: string) {
  return Array.from(new Int8Array(Buffer.from(frozen[text]!,"base64")),x=>x/512);
}
test("each clause gets at most one vote and an unavailable encoder affects only its own text",async()=>{
  const texts = ["Get food ready","Tell her to bake a loaf","Get food ready","Get across the river","Get a signal"];
  const agents = texts.map((goal,i)=>({id:String(i),goal}));
  const encode = vi.fn(async (input:string[])=>input.map(t=>{
    if (t===texts[0]) return vector(examples.meal[0]);
    if (t===texts[3]) return Array.from({length:384},(_,i)=>Number(i===0));
    if (t===texts[4]) return [1];
    return vector(t);
  }));
  const tape = await recognize(agents,encode);
  expect(tape.map(r=>r.result)).toEqual(["meal","none","meal","none","literal"]);
  expect(encode.mock.calls.slice(1).map(([v])=>v)).toEqual([[texts[0]],[texts[3]],[texts[4]]]);
  expect(JSON.stringify(tape)).not.toContain("food ready");
  expect(checkedGoals(agents,tape)).toEqual(tape);
  expect(()=>checkedGoals(agents,tape.slice(1))).toThrow(/Missing/);
  expect(()=>checkedGoals(agents,[{...tape[0],result:"cut"},...tape.slice(1)])).toThrow(/digest/);
  expect(()=>checkedGoals(agents,tape.toReversed())).toThrow();
  expect(()=>checkedGoals([{id:"0",goal:"Something else."},...agents.slice(1)],tape)).toThrow(/digest/);
});
test("no service falls back to literal goals, replay never calls a service",async()=>{
  const agents=[{id:"one",goal:"Read a book."}];
  const request = vi.spyOn(globalThis,"fetch").mockRejectedValue(Error("off"));
  try {
    const {personalProjects}=await initialGoals(agents,{});
    expect(personalProjects[0]?.result).toBe("literal");
    expect(request).toHaveBeenCalledOnce();
    await expect(initialGoals(agents,{personalReplay:true})).rejects.toThrow(/Missing/);
    const replay=await initialGoals(agents,{personalReplay:true,personalGoalTape:personalProjects});
    expect(replay.personalProjects).toEqual(personalProjects);
    expect(request).toHaveBeenCalledOnce();
  } finally { request.mockRestore(); }
});

test("one recorded result can hold several personal acts but cannot be used for a different owner",async()=>{
  const a={id:"one",name:"Jo Lane",goal:"Jo wants to sew a bag. He plans to sketch the pattern."};
  const tape=await recognize([a],async input=>input.map(vector));
  expect(tape[0]?.result).toBe("drawing+sewing");
  expect(checkedGoals([a],tape)).toEqual(tape);
  expect(()=>checkedGoals([{...a,name:"Ray Lee"}],tape)).toThrow(/digest/);
});

test("keeping somebody's activity on track does not assign that activity to the supervisor",async()=>{
  const texts=["Keep her piano practice on schedule","Keep Jo's reading on track","Tell Kim to rehearse a song","Sew her blouse"];
  const encode=vi.fn(async(input:string[])=>input.map(t=>texts.includes(t)?vector(examples.music[0]):vector(t)));
  const tape=await recognize(texts.map((goal,i)=>({id:String(i),goal})),encode);
  expect(tape.map(r=>r.result)).toEqual(["none","none","none","sewing"]);
  expect(encode).toHaveBeenCalledOnce();
});
