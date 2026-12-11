// The seeded robot hardware of one person: head, enamel finish, aerial, chassis, display and face. The
// portrait, the 3D bodies and the live session all read the same parts from the person's id.
export const robotTones: readonly (readonly [string, string, string, string])[] = [
  ["#fff4d7", "#e0cda3", "#b49e7b", "#706553"],
  ["#d4f7f6", "#68c6c6", "#42999c", "#27575f"],
  ["#d8eea9", "#91b563", "#648641", "#435b35"],
  ["#fff1ac", "#ebbe50", "#be9039", "#795d35"],
  ["#ffe2c0", "#e88a62", "#b35e48", "#6c3e3c"],
  ["#c9dcff", "#7c9ee1", "#566fac", "#37456d"],
  ["#f4dffa", "#be90cf", "#8b67a5", "#544663"],
  ["#ffdfdf", "#cf8098", "#a65a72", "#654250"],
  ["#cad7dc", "#91a4ae", "#5f727e", "#394952"],
];
export const robotEnamel = (hardware: RobotHardware): string => robotTones[hardware.finish]?.[1] ?? "#91a4ae";

export type Chassis = "scout" | "standard" | "armoured";
export type RobotDisplay = "optics" | "matrix" | "signal";

export interface RobotHardware {
  head: number;
  finish: number;
  aerial: number;
  chassis: Chassis;
  display: RobotDisplay;
  ears: number;
  eye: number;
  mouth: number;
  tilt: number;
  stance: number;
}

const chassisKinds: readonly Chassis[] = ["scout", "standard", "armoured"];
const displays: readonly RobotDisplay[] = ["optics", "matrix", "signal", "optics"];

// Every drawn body asks for its hardware every frame: each id's is worked out once, dropped wholesale past a bound.
const known = new Map<string, RobotHardware>();

/** The hardware seeded by an id, the same object each time it is asked for: read it, never change it. */
export function robotHardware(id: string): RobotHardware {
  let hardware = known.get(id);
  if (!hardware) {
    if (known.size >= 50000) known.clear();
    known.set(id, hardware = seededHardware(id));
  }
  return hardware;
}

function seededHardware(id: string): RobotHardware {
  let hash = 2166136261;
  for (const ch of id) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  const bits = (hash ^ (hash >>> 16)) >>> 0;
  return {
    head: bits % 3,
    finish: (bits >>> 4) % robotTones.length,
    aerial: (bits >>> 9) % 7,
    chassis: chassisKinds[(bits >>> 26) % 3] ?? "standard",
    display: displays[(bits >>> 15) % 4] ?? "optics",
    ears: (bits >>> 12) % 3,
    eye: (bits >>> 5) % 3,
    mouth: (bits >>> 3) % 3,
    tilt: ((((bits >>> 20) % 7) - 3) * Math.PI) / 180,
    stance: ((bits >>> 24) % 3) - 1,
  };
}

