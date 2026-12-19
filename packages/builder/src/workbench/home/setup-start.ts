// What a setup step shows of its start and how it creates the project, whatever the kind.
import type * as React from "react";
import type { Society } from "@noopolis/model";

export interface SetupStart {
  /** Where it starts: the world, the city area or the ready-made team. */
  world: string;
  /** How many people it starts with, when known before it is made. */
  people?: number | undefined;
  /** The ready-made design it copies, when it copies one. */
  design?: Society | undefined;
  /** Whether it copies a ready-made design. */
  sample: boolean;
  cover: React.ReactNode;
  defaultName: string;
  /** The chooser behind the world button. */
  picker: React.ReactNode;
  create: (name: string) => void;
}

/** One line of the session a design runs: its step and where it runs. */
export function sessionLine(design: Society | undefined): string {
  const step = design?.liveSession?.simSecondsPerTick;
  return (step ? step + " s steps" : "Default steps") + " · Local simulation";
}

/** One line of where and when it starts: the world, day one and the start time when the design sets one. */
export function startLine(world: string, design: Society | undefined): string {
  const minute = design?.liveSession?.startMinute;
  const time = minute === undefined ? "" : " · " + String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");
  return world + " · Day 1" + time;
}
