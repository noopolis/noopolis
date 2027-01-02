// The inspector: the selected node's panel with its tabs, the setup panels of new groups and agents, and the forms that edit
// the project, relationships, trips and the simulation.
export { createEditing, type EditingContext } from "./editing.ts";
export { placingOf } from "./group-draft.ts";
export { editSimulation } from "./SimulationPanel.tsx";
export { editPersonalTransport } from "./PersonalTransportDialog.tsx";
export { changeAccess } from "./ToolsPanel.tsx";
// The Routine tab's calendar parts and the model they draw, for the design sample page.
export { RoutineDayView, RoutineLiveCard, type RoutineDayViewProps } from "./RoutineDayView.tsx";
export { RoutineLegend, RoutineMonthBar, RoutineMonthView, type RoutineMonthViewProps } from "./RoutineMonthView.tsx";
export { buildRoutineCalendar, parseIsoDate } from "./routine-calendar.ts";
export type { RecordedSessionEvent, RoutineSessionSnapshot } from "./routine-calendar-types.ts";
export { primaryOutcome } from "./branch-primary.ts";

export const loadInspector = () => import("./Inspector.tsx");
