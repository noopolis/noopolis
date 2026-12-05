import type { SimDeclarations, SimWorld } from "./simfile.ts";

const day = 1440;
const wrap = (n: number) => ((n % day) + day) % day;
const derived = (range: string, eq: string) => ({ scope: "global", range, derive: { eq } });

// A two-hour twilight follows the same local clock as the resident's journeys.
export function daylightDeclarations(world: Partial<SimWorld> | null | undefined, startMinute = 0): SimDeclarations {
  const clock = world?.variables?.local_minute?.scope === "global" ? "local_minute" : startMinute + " + t / 60";
  return { variables: {
    daylight_minute: derived("0..1440", "mod(" + clock + ", 1440)"),
    daylight_light: derived("0..1", "smoothstep(" + dawn.join(", ") + ", daylight_minute) * (1 - smoothstep(" + dusk.join(", ") + ", daylight_minute))"),
  } };
}

// Sunrise from 05:00 to 07:00 and sunset from 17:00 to 19:00, in local minutes.
const dawn = [300, 420] as const, dusk = [1020, 1140] as const;
const smoothstep = ([from, to]: readonly [number, number], x: number): number => {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** The package's light at a local minute, as the engine derives daylight_light. */
export const daylightLight = (minute: number): number => smoothstep(dawn, wrap(minute)) * (1 - smoothstep(dusk, wrap(minute)));

export function daylightPhase(minute: number, light: number): "night" | "day" | "dawn" | "dusk" {
  if (light <= .00001) return "night";
  if (light >= .99999) return "day";
  return wrap(minute) < 720 ? "dawn" : "dusk";
}

export function sampleDaylight(variables: Record<string, number>): { minute: number; light: number; phase: string } | undefined {
  if (!Number.isFinite(variables.daylight_minute) || !Number.isFinite(variables.daylight_light)) return undefined;
  const minute = wrap(variables.daylight_minute as number), light = Math.max(0, Math.min(1, variables.daylight_light as number));
  return { minute, light, phase: daylightPhase(minute, light) };
}
