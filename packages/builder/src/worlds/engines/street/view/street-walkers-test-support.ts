import type { StreetWalkers } from "./street-walkers.ts";

// Traffic tests keep every vehicle and leave the pavements empty.
export const vehicleWalkers: StreetWalkers = {
  *prepareCrowd() { yield; },
  *prepareSquares() { yield; },
  prepare({ vehicles = [] }) {
    return { robots: [], vehicles, dots: null, drawnWalkers: 0, drawnDots: 0, drawnRobots: 0 };
  },
  *prepareSteps(input) {
    yield;
    return this.prepare(input);
  },
};
