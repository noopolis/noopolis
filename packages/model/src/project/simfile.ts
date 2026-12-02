// The parts of a Simfile world document that Noopolis reads and writes. Authored worlds may hold more.
export interface SimClock { seed?: string; tick?: string; sim_per_tick?: string; speed?: number; [key: string]: unknown }
export interface SimVariable {
  scope?: string;
  range?: string;
  initial?: number;
  derive?: { eq: string };
  fed_by?: string;
  [key: string]: unknown;
}
export interface SimGenerator {
  kind: string;
  variable: string;
  set_eq?: string;
  delta_eq?: string;
  uniform?: number[];
  [key: string]: unknown;
}
export interface SimPlace { label?: string; [key: string]: unknown }
// A walking route's gates: [fraction along the path, node] pairs, optionally per walker.
export type SimGate = [number, unknown];
export interface SimWalk { via: SimGate[]; reverse_via?: SimGate[]; by_agent?: Record<string, { via: SimGate[] }> }
export interface SimRoute {
  from: string;
  to: string;
  mode?: string;
  direction?: string;
  travel_ticks?: number;
  walk?: SimWalk;
  [key: string]: unknown;
}
export interface SimRule { do?: { route?: string | undefined; [key: string]: unknown }[] | undefined; [key: string]: unknown }
export interface SimNavigation { links?: unknown[][]; changes?: unknown[]; [key: string]: unknown }
export interface SimWorld {
  simfile_version?: string;
  name?: string;
  spawnfile?: string;
  clock: SimClock;
  variables?: Record<string, SimVariable>;
  generators?: Record<string, SimGenerator>;
  places?: Record<string, SimPlace>;
  presence?: Record<string, string>;
  routes?: Record<string, SimRoute>;
  rules?: Record<string, SimRule>;
  world?: { grants?: Record<string, unknown>; [key: string]: unknown };
  navigation?: SimNavigation;
  [key: string]: unknown;
}
// Declarations a world package adds to a Simfile.
export interface SimDeclarations {
  variables: Record<string, SimVariable>;
  generators?: Record<string, SimGenerator>;
}
