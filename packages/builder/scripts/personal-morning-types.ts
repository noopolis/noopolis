import type { Society } from "@noopolis/model";
import type { SleepState } from "./society-sleep.ts";
import type { BodyBudget } from "./society-interoception.ts";
import type { HomeTask } from "./society-task-state.ts";
import type { AgentState } from "./society-world-types.ts";

export interface MorningInput {
  project: Society;
  startMinute: number;
  saved?: unknown;
  /** `saved` is the morning this very run began with: what was edited since changes nothing about it. */
  own?: boolean;
  read?: (key: Key) => Promise<unknown>;
  keep?: (key: Key,state:Morning) => Promise<void>;
  open?: (settings:string,input:import("../src/simulation/live/index.ts").SessionInput) => Promise<import("../src/simulation/live/index.ts").LiveSession>;
}
export type Budget = {body:BodyBudget; mood:number; minute?:number|undefined};
export interface PrivateMorning {
  id: string;
  body?: Budget;
  sleep?: SleepState;
  place?: string;
  spot?: string;
  sitting?: boolean;
  outside?: boolean;
  bathroom?: {at:number;waiting:boolean;home:string};
  memory: string;
  finished: [string,number][];
  listening: ReturnType<import("./society-speech-delivery.ts").SpeechDelivery["listening"]>;
  signs: string[];
  attention: Pick<AgentState,"gestures"|"witnessedNods"|"waitingFor"|"clockWait">;
  heard: AgentState["heard"];
  said: AgentState["said"];
  work?: HomeTask;
  inHand: AgentState["items"];
  serving?: { label: string; portionSec: number };
  cup?: NonNullable<AgentState["openCup"]>;
  paused: (HomeTask & {at:number})[];
}
export interface Key {
  format: "morning-1";
  scene: string;
  startMinute: number;
  seed: string;
  rule: number;
  input: string;
}
export interface Morning extends Key {
  market?: import("./society-market-morning.ts").MarketStock;
  food?: import("./society-made-morning.ts").MadeStock;
  moves?: import("./society-portable-morning.ts").PortableMove[];
  people: PrivateMorning[];
  checksum: string;
}
