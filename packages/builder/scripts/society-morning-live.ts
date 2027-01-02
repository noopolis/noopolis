import { clockTime } from "@noopolis/model";
import { loadStreetData } from "../src/worlds/contract/index.ts";
import { importEngine, isBodyAct, loadEngine, type LiveSession, type SessionInput } from "../src/simulation/live/index.ts";
import { compileSocietyClock, indoorRecorder } from "./society-observe.ts";
import { sealMorning } from "./personal-morning.ts";
import { firstHour } from "./society-morning-run.ts";
import type { LiveMorning } from "./society-options.ts";

async function inWorker(_settings:string,input:SessionInput): Promise<LiveSession> {
  await loadEngine(input.settings);
  const engine=await importEngine<{createSession(input:SessionInput):LiveSession}>(input.settings);
  return engine.createSession(input);
}

/** Run the same people and physical world up to, but excluding, the first displayed second. It brings the whole
 * street with it, so only who has to live a morning loads it. */
export const liveMorning:LiveMorning=async(options,key,create)=>{
  const {morning,...base}=options, personal=options.mindConfig?.personal;
  delete base.savedProject;
  if(!morning || !personal) throw Error("No morning to live.");
  const {project,startMinute}=morning, start=firstHour(options);
  const ticks=(startMinute-start)*60;
  const progress=(note:string,morning:string)=>options.post({kind:"state",phase:"running",note,morning});
  progress("No matching morning saved. Running from "+start/60+":00.",clockTime(start));
  await loadStreetData(project);
  const {settings,input}=compileSocietyClock(project,{mindConfig:options.mindConfig,startMinute:start,ticks,simSecondsPerTick:1},options.seed);
  const session=await (morning.open ?? inWorker)(settings,input);
  const indoors=indoorRecorder(project), observe=indoors.observations(input);
  const run=await create({...base, models:{}, narrator:null, local:null, beatMs:0, captureTraining:false,
    mindConfig:{...options.mindConfig,personal:{...personal,mode:"plain"}},
    post(event){
      indoors.note(event);
      if (event.kind!=="act" || !event.agent || !event.go) return;
      const act={actor:event.agent,...event.go};
      if(isBodyAct(act)) session.act?.([act]);
    }});
  try {
    let last=performance.now();
    for(let i=0;i<ticks;i++){
      const frame=session.step(), seen=observe(frame);
      indoors.at(seen.simTimeSec ?? 0);
      run.observe(seen);
      if(i) run.step();
      await run.idle();
      if(frame.done && i+1<ticks) throw Error("Morning stopped before the scene.");
      if(i%60===0 && performance.now()-last>=2000) {
        progress("Running morning at "+seen.time,seen.time);
        await new Promise(resolve=>setTimeout(resolve,0));
        last=performance.now();
      }
    }
    const {people,moves,food,market}=run.snapshot();
    return sealMorning(key,people,moves,food,market);
  } finally { run.stop(); }
};
