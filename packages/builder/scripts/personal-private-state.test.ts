import { readFileSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";
import { flat } from "./personal-flat-fixture.ts";

// Recomputed from the profile or the current observation. Never restore a stale choice menu.
// Keys are <file>.<collection>. A new persistent collection must pass through a checkpoint.
const derived:Record<string,string>={
  "counter.sales":"read from the priced things of the place",
  "expression.recent":"recent lines in the current request",
  "interests.projects":"projects read from the profile",
  "life-reader.map":"text parser lookup",
  "life-reader.words":"words of one clause",
  "life-record.people":"people extracted once while parsing a life",
  "life-record.kept":"fixed selection of worries",
  "life-saved.seenActs":"deduplication inside the reader",
  "life-saved.ids":"validation inside the reader",
  "life-saved.people":"names from profile ties",
  "life.steps":"fixed per-aim steps from the record",
  "life.told":"fixed wording from the record",
  "runtime.household":"household membership from the scene",
  "talk-life.seen":"duplicate checks when extracting subjects",
  "talk-near.seen":"deterministic vector cache by text",
  "talk-voice.seen":"voice sheet validation",
  "talk-voice.open":"voice sheet vocabulary",
  "talk-voice.secret":"voice sheet exclusions",
  "talk-voice.exact":"fixed lookup table of the loaded voice sheets",
  "talk-voice.greet":"greetings in the sheets",
  "talk-voice.thank":"thanks in the sheets",
  "talk-voice.backs":"return questions in the sheets",
  "talk-world.menu":"rebuilt before each choice from visible facts",
  "talk-world.later":"later forms in the own voice sheet",
  "talk-world.knowers":"who knows a subject, from the own voice sheet",
  "talk-fit.hiddenFrom":"voice sheet validation",
  "talk-fit.replies":"written replies of the own voice sheet",
  "talk-fit.next":"written next lines of the own voice sheet",
  "talk-voice.kinds":"kinds of lines in the sheets",
  "talk-voice.written":"written replies in the sheets",
  "talk-voice.notNow":"written \"not now\" in the sheets",
  "talk-voice.chains":"written openings in the sheets",
  "talk-voice.moments":"written lines for a till and a visit in the sheets",
};

test("a private collection is in the saved person or has a reason to be rebuilt",async()=>{
  const {runtime,pass}=flat({},{},true);
  await pass(5);
  const fields=new Set<string>();
  function visit(value:string) {
    const row=JSON.parse(value);
    if (Array.isArray(row)) for(const key of Object.keys(row[1])) fields.add(key);
    else for(const child of Object.values(row)) visit(String(child));
  }
  visit(runtime.clocks.get("ana")!.save());
  const missing:string[]=[];
  for(const file of readdirSync(import.meta.dirname)) {
    if(!/^personal-[\w-]+\.ts$/.test(file) || file.endsWith("-fixture.ts")) continue;
    const source=readFileSync(import.meta.dirname+"/"+file,"utf8");
    // Closure fields declared in a person factory. Module constants and inner loop scratch are not personal history.
    for(const line of source.split("\n").filter(l=>/^ {2}(?:let|const) /.test(l))) {
      for(const [,key] of line.matchAll(/(\w+)\s*=\s*new (?:Map|Set)\b/g)) {
        const name=file.slice(9,-3)+"."+key;
        if(derived[name]) continue;
        const recorded=[...source.matchAll(/checkpoint\(\{([^}]*)\}/g)].some(([,keys])=>keys!.split(",").map(k=>k.split(":")[0]!.trim()).includes(key!));
        if(!recorded || !fields.has(key!)) missing.push(name);
      }
    }
  }
  expect(missing).toEqual([]);
});
