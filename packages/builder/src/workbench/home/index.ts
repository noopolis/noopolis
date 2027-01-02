// The Projects page (original landing, saved projects sidebar, scene loop backdrop, V33 new simulation setup, preset
// chooser and folder panel) and the About page.
export { About } from "./About.tsx";
export { showStarter } from "./home.ts";
export { HomeVideo } from "./HomeVideo.tsx";
export { SavedProjects } from "./SavedProjects.tsx";
export { StartProject, type CreateProject, type StartProjectProps } from "./StartProject.tsx";
export { buildNewSimItems } from "./new-simulation-items.ts";
export { publishedPickerLaunch } from "./new-simulation-launch.ts";
export const loadNewSimulation = () => import("./NewSimulation.tsx");
export { choosingStart, isCreating, isSceneStart, Welcome, type WelcomeProps } from "./Welcome.tsx";
