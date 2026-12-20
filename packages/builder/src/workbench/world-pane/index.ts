// The world pane that hosts a world engine (and its markup for harnesses that mount an engine directly),
// and the World builder that sizes the population, transport and daily life of that world.
export { WorldPane, type WorldMount, type WorldPaneProps } from "./WorldPane.tsx";
export { renderWorldPane, WorldMarkup, type WorldMarkupProps } from "./WorldMarkup.tsx";
export type { WorldGraph } from "./world-graph.ts";
export { WorldToolsDock, type WorldToolsDockProps } from "./WorldToolsDock.tsx";
export { WorldBuilderDrawer, WorldBuilderToggle, type PersistDraft } from "./WorldBuilder.tsx";
// What a run measured, as plain numbers: per branch of a what-if, and how far a scheduled bulletin spread.
export { summarizeRun, type RunMeasures } from "./instrument-summary.ts";
export { messageSpread, type BulletinSpread, type LedgerEvent, type SpreadReport } from "./message-spread.ts";
