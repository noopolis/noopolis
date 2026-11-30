const day = 1440;
const wrap = n => ((n % day) + day) % day;
const derived = (range, eq) => ({ scope: "global", range, derive: { eq } });

// A two-hour twilight follows the same local clock as the resident's journeys.
export function daylightDeclarations(world, startMinute = 0) {
  const clock = world?.variables?.local_minute?.scope === "global" ? "local_minute" : startMinute + " + t / 60";
  return { variables: {
    daylight_minute: derived("0..1440", "mod(" + clock + ", 1440)"),
    daylight_light: derived("0..1", "smoothstep(300, 420, daylight_minute) * (1 - smoothstep(1020, 1140, daylight_minute))"),
  } };
}

export function daylightPhase(minute, light) {
  if (light <= .00001) return "night";
  if (light >= .99999) return "day";
  return wrap(minute) < 720 ? "dawn" : "dusk";
}

export function sampleDaylight(variables) {
  if (!Number.isFinite(variables.daylight_minute) || !Number.isFinite(variables.daylight_light)) return undefined;
  const minute = wrap(variables.daylight_minute), light = Math.max(0, Math.min(1, variables.daylight_light));
  return { minute, light, phase: daylightPhase(minute, light) };
}
