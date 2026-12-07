// The inspector: the selected node's panel with its tabs, and the forms that edit societies, groups,
// agents, relationships, trips and the simulation.
import { enrichLiveFrame, recordLiveFrame } from "./agent-pov.ts";
import { installLiveObserve } from "../shared/index.ts";

installLiveObserve({ enrich: enrichLiveFrame, record: recordLiveFrame });

export { Inspector } from "./Inspector.tsx";
export { createEditing, type EditingContext } from "./editing.ts";
export { editSimulation } from "./SimulationPanel.tsx";
export { changeAccess } from "./ToolsPanel.tsx";
export { openRepoResourceForm } from "./RepoResourceForm.tsx";
