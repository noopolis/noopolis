// The V33 Systems overview, as data: the three roles (Instruments, Services, Interventions) and the real services a
// world can run, each with its state and what it opens. Pure, so the page and its tests read the same rows. Nothing
// here is invented: a service shows only when the project or the live run holds it, and an intervention only when the
// world pane offers its control.

export type SystemsPage = "overview" | "services" | "interventions";

export interface ServiceRow {
  id: string;
  name: string;
  active: boolean;
  detail: string;
  /** The row opens its own settings in place when true. */
  configurable: boolean;
}

export interface InterventionRow {
  id: "edit-street" | "edit-world";
  name: string;
  detail: string;
  /** Why the control cannot be used right now, when it cannot. */
  unavailable?: string;
}

export interface RoleSummary {
  id: "instruments" | "services" | "interventions";
  name: string;
  /** Who uses it, as the V33 overview words it. */
  audience: string;
  detail: string;
}

const plural = (n: number, one: string, many = one + "s"): string => `${n} ${n === 1 ? one : many}`;

/** The services of a run: the ones residents live with, kept apart from the session's own engine and clock. */
export function serviceRows(rows: readonly ServiceRow[]): ServiceRow[] {
  const session = new Set(["simfile", "clock"]);
  return rows.filter((row) => !session.has(row.id));
}

/** The one-line summary of a service group: how many of its services run. */
export function servicesDetail(rows: readonly ServiceRow[]): string {
  const running = rows.filter((row) => row.active).length;
  return rows.length ? `${running} of ${plural(rows.length, "service")} running` : "None in this world";
}

/** The interventions the world pane can offer now. `streetControl` is whether its Edit street control exists. */
export function interventionRows(streetControl: boolean): InterventionRow[] {
  return [
    {
      id: "edit-street", name: "Edit street", detail: "Change street sections while the simulation runs",
      ...(streetControl ? {} : { unavailable: "This world has no street to edit." }),
    },
    { id: "edit-world", name: "Edit world", detail: "Add places, people and transit with the Build tools" },
  ];
}

export function roleSummaries(services: readonly ServiceRow[], interventions: readonly InterventionRow[]): RoleSummary[] {
  const open = interventions.filter((row) => !row.unavailable).length;
  return [
    { id: "instruments", name: "Instruments", audience: "Observer", detail: "Measure what happens" },
    { id: "services", name: "Services", audience: "Residents", detail: servicesDetail(services) },
    { id: "interventions", name: "Interventions", audience: "Designer", detail: open ? plural(open, "way") + " to change the run" : "None available" },
  ];
}
