import { morningKey, readMorning } from "./personal-morning.ts";
import type { Morning } from "./personal-morning-types.ts";
import { deriveHabitProfile } from "./society-sleep.ts";
import { rulesOf } from "./society-rules.ts";
import type { CreateMorning, SocietyOptions } from "./society-options.ts";

export function firstHour(o: Pick<SocietyOptions,"agents"|"seed">) {
  const waking=o.agents.map(person=>{
    const habit=deriveHabitProfile(person,o.seed);
    return Math.min(habit.wakeStartMin,habit.alarmMin ?? Infinity);
  });
  return Math.max(0,Math.floor(Math.min(1440,...waking)/60)*60);
}

/** The morning these people bring to their first displayed second: a saved one that fits, or else one they live now. */
export async function morningOf(options:SocietyOptions, create:CreateMorning):Promise<Morning|undefined> {
  const {morning}=options, personal=options.mindConfig?.personal;
  if (!morning || personal?.expression!=="personal" || !rulesOf(options.recordedRules).burn) return;
  const {startMinute,saved}=morning;
  if (!Number.isInteger(startMinute) || startMinute<0 || startMinute>=1440) throw Error("Invalid morning start.");
  if (startMinute<=firstHour(options)) return;
  const key=morningKey(options,morning);
  if((options.personalReplay || morning.own) && saved && typeof saved==="object" && "input" in saved && typeof saved.input==="string")
    key.input=saved.input; // The recording, or the run that goes on, owns its original lives and voices.
  const stored=saved ?? await morning.read?.(key);
  const cached=readMorning(stored,key,options.agents);
  if (cached) return cached;
  if (options.personalReplay) throw Error("Recording lacks its morning state.");
  if (!options.liveMorning) throw Error("No morning is saved, and nothing here can live one.");
  const lived=await options.liveMorning(options,key,create);
  await morning.keep?.(key,lived);
  return lived;
}
