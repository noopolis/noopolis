// The inspector: the selected node's panel with its tabs, and the forms that edit societies, groups,
// agents, relationships, trips and the simulation, and the example world a skin is previewed with.
export { Inspector } from "./Inspector.tsx";
export { createEditing, type EditingContext } from "./editing.ts";
export { skinExample, type SkinExample } from "./SkinSample.tsx";
export { editSimulation } from "./SimulationPanel.tsx";
export { changeAccess } from "./ToolsPanel.tsx";
