import { createHash } from "node:crypto";
import { projectClauses, type GoalOwner, type ProjectReceipt } from "@noopolis/builder/society";

// Plain activity descriptions. No biographies, scene vocabulary or other people's goals.
export const examples =
{
"meal":["Cook a hot dinner on the stove.","Bake food for my family.","Prepare a meal in the kitchen."],
"drawing":["Draw a picture with my pencils.","Sketch the landscape.","Work on a drawing in my art pad."],
"read":["I like reading fiction.","Read several chapters of a book.","Settle down to read a story."],
"laptop":["Use a laptop for my work.","Type at the computer.","Edit a file on my laptop."],
"sewing":["Sew fabric at my sewing table.","Mend clothes with needle and thread.","Stitch a hem."],
"writing":["Write a letter by hand.","Make notes on paper.","Write in a diary with a pen."],
"music":["Play a musical instrument.","Practice music for the orchestra.","Rehearse a tune on the cello."],
"budget":["Check the balance of my account.","See my savings on the banking app.","Check how much cash is in the bank."],
"shopping":["Buy supplies at a grocery store.","Make my shopping list.","Go to the supermarket for food."],
"cut":["Cut pieces out of cardboard.","Use scissors for a cardboard craft.","Cut up a cardboard box for my project."]
} as const;
const model = "all-minilm:22m";
const pin = "1b226e2802dbb772b5fc32a58f103ca1804ef7501331012de126ab22f67475ef";
type Vector = readonly number[];
type Agent = GoalOwner;
type Encoder = (input: string[]) => Promise<readonly Vector[]>;
const digest = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("hex");
const version = digest([pin, examples, "personal-clauses-v2", .42, .06]);
const dot = (a: Vector,b: Vector) => a.reduce((s,x,i)=>s+x*b[i]!,0);
function unit(v: Vector) {
  const size = Math.sqrt(dot(v,v));
  if (v.length !== 384 || !v.every(Number.isFinite) || !(size > 0) || !Number.isFinite(size)) throw Error("Invalid goal vector");
  return v.map(x=>x/size);
}
const object = (x: unknown): x is Record<string,unknown> => !!x && typeof x === "object" && !Array.isArray(x);
/** The local Ollama server with the encoder above. */
const service = (process.env["NOOPOLIS_GOAL_ENCODER"] ?? "http://127.0.0.1:11434") + "/api/";
async function local(input: string[]) {
  const safe = { redirect: "error", signal: AbortSignal.timeout(6000) } as const;
  const tags = await fetch(service+"tags",safe);
  const list: unknown = await tags.json();
  if (!tags.ok || !object(list) || !Array.isArray(list.models)
      || !list.models.some((m:unknown)=>object(m) && m.name===model && m.digest===pin)) throw Error("Local encoder absent");
  const reply = await fetch(service+"embed",{...safe,method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({input,model,truncate:false})});
  const result: unknown = await reply.json();
  if (!reply.ok || !object(result) || !Array.isArray(result.embeddings) || result.embeddings.length!==input.length)
    throw Error("Incomplete local vectors");
  return result.embeddings as Vector[];
}
function receipt(a: Agent, result: string): ProjectReceipt {
  return {agent:a.id,result,digest:digest([version,a.id,a.name ?? "",a.goal ?? "",a.items?.map(i=>[i.kind,i.label,i.count]),result])};
}

/** Run once before the clock. Each text is encoded independently. One result can never depend
 * on how similar another person's text is, or how often an activity occurs in this cast. */
export async function recognize(agents: readonly Agent[], encode: Encoder = local): Promise<ProjectReceipt[]> {
  const plans = agents.map(projectClauses);
  const input = Object.values(examples).flat();
  let vectors: Map<string,number[]>;
  try {
    const encoded = await encode(input);
    vectors = new Map(input.map((text,i)=>[text,unit(encoded[i]!)]));
  } catch {
    return agents.map(a=>receipt(a,"literal"));
  }
  const centers = Object.entries(examples).map(([name,samples])=>({
    name,vector:unit(samples.map(s=>vectors.get(s)!).reduce((a,b)=>a.map((x,i)=>x+b[i]!))),
  }));
  const results: ProjectReceipt[] = [];
  for (const [index,a] of agents.entries()) {
    const projects = new Set<string>();
    try {
      for (const clause of plans[index]!) {
        if (clause.activity) { projects.add(clause.activity); continue; }
        if (clause.modelMaking) continue; // Wait for real material to enter reach.
        const goal = clause.text;
        const v = vectors.get(goal) ?? unit((await encode([goal]))[0]!);
        vectors.set(goal,v);
        const ranked = centers.map(c=>({name:c.name,score:dot(c.vector,v)})).sort((a,b)=>b.score-a.score);
        const top = ranked[0]!;
        if (top.score>=.42 && top.score-ranked[1]!.score>=.06) projects.add(top.name);
      }
      results.push(receipt(a,[...projects].sort().join("+") || "none"));
    } catch {
      results.push(receipt(a,"literal"));
    }
  }
  return results;
}

export function checkedGoals(agents: readonly Agent[], tape: readonly unknown[]) {
  if (tape.length !== agents.length) throw Error("Missing or duplicate goal records");
  return agents.map((a,i)=>{
    const row = tape[i];
    if (!object(row) || row.agent!==a.id || typeof row.result!=="string"
      || !(["none","literal"].includes(row.result) || row.result.split("+").every(k=>Object.hasOwn(examples,k)))) throw Error("Invalid recorded goal");
    const expected = receipt(a,row.result);
    if (expected.digest!==row.digest) throw Error("Goal digest mismatch");
    return expected;
  });
}
export async function initialGoals(agents: readonly Agent[], opts: {personalReplay?:boolean; personalGoalTape?:readonly unknown[]}) {
  if (opts.personalReplay || opts.personalGoalTape) return {personalProjects:checkedGoals(agents,opts.personalGoalTape ?? [])};
  return {personalProjects:await recognize(agents)};
}
