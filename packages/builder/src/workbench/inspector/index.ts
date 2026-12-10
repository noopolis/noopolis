// The inspector: the selected node's panel with its tabs, and the forms that edit societies, groups,
// agents, relationships, trips and the simulation.
export { Inspector } from "./Inspector.tsx";
export { createEditing, type EditingContext } from "./editing.ts";
export { editSimulation } from "./SimulationPanel.tsx";
export { editPersonalTransport } from "./PersonalTransportDialog.tsx";
export { changeAccess } from "./ToolsPanel.tsx";
export { openRepoResourceForm } from "./RepoResourceForm.tsx";
