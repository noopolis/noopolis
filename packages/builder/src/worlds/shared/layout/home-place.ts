// Home furniture reports the point that supports a resident and the aisle used to reach it.
import type { Point3 } from "../../core/index.ts";

export interface HomePlace {
  at: Point3;
  heading: number;
  aisleX: number;
  posture: "seated" | "standing" | "working";
  resident?: string;
}

export function homeSeat(x: number, top: number, z: number, heading: number, front = .22, aisleX = x): HomePlace {
  // The hips stay on the support, with room in front of its edge for bent shins.
  const offset = front - .10;
  return { at: [x + Math.cos(heading) * offset, top, z + Math.sin(heading) * offset], heading, aisleX, posture: "seated" };
}

export function homeStand(x: number, z: number, heading: number, working = false): HomePlace {
  return { at: [x, .14, z], heading, aisleX: x, posture: working ? "working" : "standing" };
}

export function projectHomePlace(place: HomePlace, project: (p: Point3) => Point3, spin = 0): HomePlace {
  return { ...place, at: project(place.at), aisleX: project([place.aisleX, 0, 0])[0], heading: place.heading + spin };
}
