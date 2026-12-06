// Shared domain types for an agent's calendar view (Day timeline, Month grid, Special events and Goals).
import type { LawEvent, PopulationWeekday } from "@noopolis/model";
import type { FrameAgent } from "../../simulation/live/index.ts";

export type RoutineWeekday = PopulationWeekday;
export type RoutineBlockKind = "sleep" | "commute" | "work" | "meal" | "visit" | "home" | "event";
export type RoutinePattern = "weekday" | "weekend" | "day-off" | "custom";
export type RoutineSpecialEventKind = "meeting" | "delivery" | "appointment" | "law" | "world" | "incident";
export type RoutineIncidentKind = "late" | "gave-up" | "rerouted" | "delay";
export type RoutineLiveStatus = "on-plan" | "in-transit" | "late" | "off-plan" | "gave-up" | "standby";

export interface RoutinePlaceRef {
  placeId: string;
  placeName: string;
  placeTargetId?: string | undefined;
}

export interface RoutineBlock {
  id: string;
  kind: RoutineBlockKind;
  title: string;
  subtitle?: string | undefined;
  startMinute: number;
  endMinute: number;
  placeId?: string | undefined;
  placeName?: string | undefined;
  placeTargetId?: string | undefined;
  mode?: string | undefined;
  channels?: readonly string[] | undefined;
  tripId?: string | undefined;
  source: "trip" | "activity" | "goal" | "schedule" | "inferred";
}

export interface RoutineSpecialEvent {
  id: string;
  kind: RoutineSpecialEventKind;
  title: string;
  detail?: string | undefined;
  dayIndex?: number | undefined;
  dateIso?: string | undefined;
  weekdays?: readonly RoutineWeekday[] | undefined;
  startMinute?: number | undefined;
  endMinute?: number | undefined;
  placeId?: string | undefined;
  placeName?: string | undefined;
  placeTargetId?: string | undefined;
  incident?: RoutineIncidentKind | undefined;
  minutesLate?: number | undefined;
  source: "trip" | "goal" | "schedule" | "civics" | "world" | "session";
}

export interface RoutineLiveComparison {
  live: boolean;
  currentMinute: number;
  currentDayIndex: number;
  actualLabel: string;
  actualPlaceId?: string | undefined;
  actualPlaceName?: string | undefined;
  actualPlaceTargetId?: string | undefined;
  plannedBlock?: RoutineBlock | undefined;
  status: RoutineLiveStatus;
  statusLabel: string;
  detail?: string | undefined;
}

export interface RoutineDaySchedule {
  dateIso: string;
  dayIndex: number;
  weekday: RoutineWeekday;
  pattern: RoutinePattern;
  patternLabel: string;
  workWindow?: string | undefined;
  blocks: readonly RoutineBlock[];
  events: readonly RoutineSpecialEvent[];
  incidents: readonly RoutineSpecialEvent[];
  simulated: boolean;
  historySummary?: string | undefined;
  isToday: boolean;
}

export interface RoutineMonthDay {
  dateIso: string;
  dayOfMonth: number;
  inMonth: boolean;
  weekday: RoutineWeekday;
  dayIndex: number;
  pattern: RoutinePattern;
  patternLabel: string;
  routineCode: string;
  workWindow?: string | undefined;
  events: readonly RoutineSpecialEvent[];
  incidents: readonly RoutineSpecialEvent[];
  simulated: boolean;
  historySummary?: string | undefined;
  isToday: boolean;
}

export interface RoutineMonthView {
  year: number;
  month: number;
  label: string;
  days: readonly RoutineMonthDay[];
}

export interface RoutineGoalItem {
  id: string;
  title: string;
  placeId?: string | undefined;
  placeName?: string | undefined;
  placeTargetId?: string | undefined;
  timeLabel?: string | undefined;
  daysLabel?: string | undefined;
  detail?: string | undefined;
}

export interface RecordedSessionEvent {
  tick: number;
  dayIndex: number;
  minute: number;
  kind: string;
  actor?: string | undefined;
  target?: string | undefined;
  payload: Readonly<Record<string, unknown>>;
}

export interface RecordedLawEntry {
  tick: number;
  dayIndex: number;
  minute: number;
  event: LawEvent;
}

export interface RoutineSessionSnapshot {
  projectId: string;
  live: boolean;
  tick: number;
  startMinute: number;
  minutesPerTick: number;
  currentMinute: number;
  currentDayIndex: number;
  agent?: FrameAgent | undefined;
  events: readonly RecordedSessionEvent[];
  laws: readonly RecordedLawEntry[];
  placeLabels: Readonly<Record<string, string>>;
  anchors?: Readonly<Record<string, string>> | undefined;
  roadLabels?: Readonly<Record<string, string>> | undefined;
}

export interface RoutineCalendarModel {
  mode: "calendar" | "goals-only";
  personKind: "named" | "promoted" | "crowd";
  originLabel?: string | undefined;
  baseDateIso: string;
  currentDayIndex: number;
  currentMinute: number;
  live: boolean;
  comparison: RoutineLiveComparison;
  today: RoutineDaySchedule;
  specialEvents: readonly RoutineSpecialEvent[];
  goals: readonly RoutineGoalItem[];
  editableTrips: boolean;
  dayFor(dayIndex: number): RoutineDaySchedule;
  monthFor(year: number, month: number): RoutineMonthView;
}
