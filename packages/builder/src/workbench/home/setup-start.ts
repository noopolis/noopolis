// What a setup step shows of its start and how it creates the project, whatever the kind.
import * as React from "react";
import type { Society } from "@noopolis/model";
import { morningStart } from "../../simulation/catalog/index.ts";

/** Makes the project: its name, kind, world and, for a ready-made one, its template. */
export type CreateProject = (name: string, type: string, world: string, template?: string, area?: string) => void;

export interface SetupStart {
  /** Where it starts: the world, the city area or the ready-made team. */
  world: string;
  /** The design it starts as: the ready-made one it copies, else the empty one it makes. */
  design: Society;
  /** Whether it copies a ready-made design. */
  sample: boolean;
  cover: React.ReactNode;
  defaultName: string;
  /** The chooser behind the world button. */
  picker: React.ReactNode;
  create: (name: string) => void;
}

interface Clock { stepSeconds: number; startMinute: number }

// The clock face at a minute of the day, as the dock shows it: whole minutes, rounded down.
function clockText(minute: number): string {
  const whole = Math.floor(minute);
  return String(Math.floor(whole / 60) % 24).padStart(2, "0") + ":" + String(whole % 60).padStart(2, "0");
}

/**
 * The clock the new project's session will run on, as its session compiler works it out for the project the app
 * makes from this design (with the morning start a new city gets). Unknown until the compiler answers.
 */
export function useSessionClock(design: Society): Clock | null {
  const [clock, setClock] = React.useState<{ design: Society; clock: Clock } | null>(null);
  React.useEffect(() => {
    let live = true;
    // The preview clock can follow the rows. Its compiler also loads the street services.
    void import("../../simulation/live/index.ts").then(({ compileSession }) => {
      if (!live) return;
      const made = structuredClone(design);
      morningStart(made);
      return compileSession(made);
    }).then((prepared) => {
      const input = prepared?.input;
      if (live && input?.minutesPerTick) setClock({ design, clock: { stepSeconds: Math.round(input.minutesPerTick * 60 * 1000) / 1000, startMinute: input.settings.startMinute ?? 0 } });
    }, () => {});
    return () => { live = false; };
  }, [design]);
  return clock?.design === design ? clock.clock : null;
}

/** One line of the session: its world step and where it runs. */
export const sessionLine = (clock: Clock | null): string =>
  (clock ? clock.stepSeconds + " s steps" : "Steps") + " · Local simulation";

/** Day and compiled start minute, or Day 1 until the compiler answers. */
export const startClockLine = (clock: Clock | null): string =>
  "Day 1" + (clock ? " · " + clockText(clock.startMinute) : "");

/** One line of where and when it starts: the world, day one and the minute its clock starts. */
export const startLine = (world: string, clock: Clock | null): string =>
  world + " · " + startClockLine(clock);

const plural = (word: string): string => (/(s|x|ch|sh)$/u.test(word) ? word + "es" : /[^aeiou]y$/u.test(word) ? word.slice(0, -1) + "ies" : word + "s");

/** Who a design starts with, in the words its kind counts by: residents, the role a whole team shares, or teams. */
export function startSummary(kind: "team" | "organization" | "society", design: Society): string {
  const people = design.people.length;
  if (kind === "organization") {
    const teams = design.teams.filter((team) => team.id !== design.rootGroupId).length;
    return teams + (teams === 1 ? " team" : " teams");
  }
  if (kind === "society") return people + (people === 1 ? " resident" : " residents");
  const roles = new Set(design.people.map((person) => person.role?.trim().split(/\s+/u).at(-1)?.toLowerCase() ?? ""));
  const [role] = roles;
  if (people > 1 && roles.size === 1 && role) return people + " " + plural(role);
  return people + (people === 1 ? " person" : " people");
}
