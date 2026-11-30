// The compiled navigation world as the layout tests read it from the exported Simfile: the parts of the
// YAML document and of a live session step that the navigation tests inspect.
import type { Point3 } from "./street-path-types.ts";

// [time, node] pairs a walker passes through.
export type Waypoint = [number, number];
// [progress, x, y, z, heading]
export type PathRow = [number, number, number, number, number];
// x, y, z, heading
export type NavNode = [number, number, number, number];
export type NavLink = [number, number, string | null];

export interface Course {
  via: Waypoint[];
  path: PathRow[];
  reverse_via?: Waypoint[];
  reverse_path?: PathRow[];
  by_agent?: Record<string, Course>;
}
export interface Clearance extends Course {
  body?: unknown;
  access: Course;
  exit: Course;
}
export interface Ride {
  line?: string;
  board: string;
  alight: string;
  access: Course;
  exit: Course;
}
export interface NavRoute {
  from: string;
  to: string;
  mode?: string;
  direction?: string;
  walk?: Course;
  ride?: Ride;
  clearance?: Record<string, Clearance>;
}
export interface Stop extends Course {
  id: string;
}
export interface Service {
  mode: string;
  stops: Stop[];
}
export interface Navigation {
  nodes: NavNode[];
  links: NavLink[];
  single_file?: string[];
  foot_spacing: number;
  foot_places?: Record<string, Record<string, number>>;
  changes?: { tick: number; section: string; closed: boolean }[];
}
export interface NavWorld {
  navigation: Navigation;
  routes: Record<string, NavRoute>;
  services: Record<string, Service>;
}
export interface Compiled {
  world: NavWorld;
  session: { world: string; anchors?: Record<string, string> };
  bytes: number;
}

export interface LiveEvent {
  kind: string;
  actor: string;
  target?: string;
  payload: { place?: string; tick?: number; at?: Point3; footPlacement?: boolean };
}
// The frame type belongs to the live simulation; the tests that read it name it.
export interface SessionStep<Frame> {
  sample: { transit: { navigation?: string }[]; occupancy: Record<string, string[]> };
  events: LiveEvent[];
  frame: Frame;
}
export interface Session<Frame> {
  step(): SessionStep<Frame>;
}
