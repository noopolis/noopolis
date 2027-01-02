import { applausesOn, sceneDate, type ApplausePlace } from "@noopolis/model";
import type { WorldView } from "./society-bodies.ts";
import type { World } from "./society-world.ts";

/** The same date, city and local clock as the street renderer. An authored
 * family routine is not evidence that anyone is clapping. */
export function applauseClock(options: { calendarPlace?: ApplausePlace | undefined; startDate?: string | undefined }) {
  let day = -1, rows: ReturnType<typeof applausesOn> = [];
  return (minute: number, nextDay = 0) => {
    if (!options.calendarPlace?.timeZone || !options.startDate) return;
    if (day !== nextDay) {
      day = nextDay;
      rows = applausesOn(options.calendarPlace, sceneDate(options.startDate, day));
    }
    return rows.find(r => r.start <= minute && minute < r.end && r.custom.styles.includes("clap"))?.custom.id;
  };
}

/** A coarse acoustic assumption. Restrict the cue to awake listeners in
 * homes outside the bathroom. Nobody learns who joined, why or for how long. */
export function applauseInRange(view: WorldView, world: World, id: string) {
  return !!view.applause && !view.where(id).moving && world.placeOf(id)?.kind === "home"
    && !world.sleeping(id) && world.zoneOf(id) !== "bathroom";
}

export function streetSound() {
  const notified = new Set<string>();
  let key = "";
  return {
    reset() { key = ""; notified.clear(); },
    observe(world: World, view: WorldView) {
      const next = view.applause ? (view.day ?? 0) + "/" + view.applause : "";
      if (key === next) return;
      if (key) world.log("street-sound", { phase: "ended", eventKey: key });
      if (next) world.log("street-sound", { phase: "started", eventKey: next });
      key = next;
      notified.clear();
    },
    first(world: World, view: WorldView, id: string) {
      if (!key || notified.has(id) || !applauseInRange(view, world, id)) return false;
      notified.add(id);
      world.log("street-sound", { phase: "within-range", eventKey: key, agent: id, place: view.where(id).place });
      return true;
    },
  };
}
