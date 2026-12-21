// How a new project's first session starts, shared by the setup step that shows it and the app that makes it.
import { isSimulation, nativeWorld, type Society } from "@noopolis/model";

// A whole city plays at a minute per second, so its day is watchable; a scene that opens on one place (a newsroom, a
// café, a flat) plays in real time, so what its people say can be read as they say it.
const CITY_SPEED = 60, SCENE_SPEED = 1;

/** A new city's first session opens at 07:00, before the morning commute, at its pace: a minute per second for a city,
 * real time for a scene set in one place. Settings a design already has, and organizations, are left as they are. */
export function morningStart(project: Society): void {
  if (!isSimulation(project) || project.newsReplay || project.worldFiles?.Simfile !== undefined) return;
  if (nativeWorld(project)?.variables?.local_minute?.initial !== undefined) return;
  const settings = project.liveSession ?? {};
  const speed = settings.speed ?? (project.worldFocus?.place ? SCENE_SPEED : CITY_SPEED);
  project.liveSession = { ...settings, startMinute: settings.startMinute ?? 7 * 60, speed };
}
