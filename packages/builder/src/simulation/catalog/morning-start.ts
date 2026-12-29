// How a new project's first session starts, shared by the setup step that shows it and the app that makes it.
import { isSimulation, isStreetLayout, nativeWorld, type Society } from "@noopolis/model";

// A whole city plays at a minute per second, so its day is watchable; a scene that opens on one place (a newsroom, a
// café, a flat) plays in real time, so what its people say can be read as they say it.
const CITY_SPEED = 60, SCENE_SPEED = 1;

// A town laid out from nothing opens before its people set out. A real place opens in clear light, on a day that has
// already run: at seven its streets still lie in deep shade.
const TOWN_START = 7 * 60, PLACE_START = 10 * 60 + 30;
const TOWNS: ReadonlySet<string | undefined> = new Set([undefined, "city", "metropolis"]);
const realPlace = ({ worldLayout, worldFocus }: Society): boolean =>
  !worldFocus?.place && !TOWNS.has(worldLayout) && isStreetLayout(worldLayout);

/** A new project's first session opens at 07:00, or at 10:30 for a real place seen whole, at its pace: a minute per
 * second for a city, real time for a scene set in one place. Settings a design already has, and organizations, are left
 * as they are. */
export function morningStart(project: Society): void {
  if (!isSimulation(project) || project.newsReplay || project.worldFiles?.Simfile !== undefined) return;
  if (nativeWorld(project)?.variables?.local_minute?.initial !== undefined) return;
  const settings = project.liveSession ?? {};
  const speed = settings.speed ?? (project.worldFocus?.place ? SCENE_SPEED : CITY_SPEED);
  project.liveSession = { ...settings, startMinute: settings.startMinute ?? (realPlace(project) ? PLACE_START : TOWN_START), speed };
}
