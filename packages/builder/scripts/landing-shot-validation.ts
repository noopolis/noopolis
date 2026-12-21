// Pure validation, timing resolution, selection and formatting for the shared landing shot list.
// Kept free of Node and DOM APIs so both website builds and capture scripts can import it safely.
import { cameraPath, cameraPathDistance, type CameraKeyframe } from "./landing-camera-path.ts";
import { formatClockMinute, resolveLandingClocks } from "./landing-shot-clocks.ts";
import {
  DEFAULT_PLAYBACK_TAIL_MS,
  LANDING_CITY_IDS,
  LANDING_SHOT_KINDS,
  LANDING_SHOT_LABELS,
  LANDING_SHOT_TYPES,
  LANDING_WEATHER_STATES,
  MIN_PLAYBACK_TAIL_MS,
  type LandingShot,
  type LandingSlide,
  type LandingSlideTiming,
} from "./landing-shot-types.ts";

const SHOT_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CLOCK_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MIN_HOLD_MS = 500;
const MAX_STEP_JERK_RATIO = 0.06;
const MAX_SPEED_MULTIPLIER = 300;
const MAX_DAYLIGHT_SWEEP_MINUTES = 1440;

const VALID_CITIES = new Set<string>(LANDING_CITY_IDS);
const VALID_KINDS = new Set<string>(LANDING_SHOT_KINDS);
const VALID_TYPES = new Set<string>(LANDING_SHOT_TYPES);
const VALID_LABELS = new Set<string>(LANDING_SHOT_LABELS);
const VALID_WEATHER_STATES = new Set<string>(LANDING_WEATHER_STATES);

/** Computes the slide hold, dissolve and remaining playback tail for one shot. */
export function resolveLandingTiming(shot: LandingShot): LandingSlideTiming {
  const durationMs = Math.round(shot.durationSec * 1000);
  const dissolveMs = Math.round(shot.dissolveMs);
  const holdMs = shot.holdMs !== undefined
    ? Math.round(shot.holdMs)
    : durationMs - dissolveMs - DEFAULT_PLAYBACK_TAIL_MS;
  const tailMs = durationMs - (holdMs + dissolveMs);
  return { durationMs, holdMs, dissolveMs, tailMs };
}

/** Projects one capture shot into the website slide metadata used by index.astro. */
export function toLandingSlide(shot: LandingShot): LandingSlide {
  const { holdMs, dissolveMs } = resolveLandingTiming(shot);
  return {
    id: shot.id,
    kind: shot.kind,
    shotLabel: shot.shotLabel,
    city: shot.title,
    location: shot.location,
    alt: shot.caption,
    durationSec: shot.durationSec,
    holdMs,
    dissolveMs,
    ...(shot.portraitFocusX !== undefined ? { portraitFocusX: shot.portraitFocusX } : {}),
  };
}

function sameKeyframePose(a: CameraKeyframe, b: CameraKeyframe): boolean {
  return a.anchor[0] === b.anchor[0]
    && a.anchor[1] === b.anchor[1]
    && a.anchor[2] === b.anchor[2]
    && a.yaw === b.yaw
    && a.tilt === b.tilt
    && a.zoom === b.zoom;
}

function validateShotClocks(shot: LandingShot, fail: (message: string) => void): void {
  const clocks = shot.clocks;
  if (!clocks) return;

  if (
    clocks.simulationSpeed !== undefined
    && (!Number.isFinite(clocks.simulationSpeed) || clocks.simulationSpeed <= 0 || clocks.simulationSpeed > MAX_SPEED_MULTIPLIER)
  ) {
    fail(`clocks.simulationSpeed must be in (0, ${MAX_SPEED_MULTIPLIER}], got ${clocks.simulationSpeed}`);
  }

  const daylight = clocks.daylight;
  if (daylight) {
    const startTime = daylight.startTime ?? shot.targetTime;
    if (daylight.startTime !== undefined && !CLOCK_RE.test(daylight.startTime)) {
      fail(`clocks.daylight.startTime must be HH:MM (00:00..23:59), got "${daylight.startTime}"`);
    }
    const modeCount = [daylight.endTime, daylight.sweepMinutes, daylight.minutesPerSec]
      .filter((value) => value !== undefined).length;
    if (modeCount > 1) {
      fail("clocks.daylight may set at most one of endTime, sweepMinutes or minutesPerSec");
    }
    if (daylight.endTime !== undefined) {
      if (!CLOCK_RE.test(daylight.endTime)) {
        fail(`clocks.daylight.endTime must be HH:MM (00:00..23:59), got "${daylight.endTime}"`);
      } else if (daylight.endTime === startTime) {
        fail("clocks.daylight.endTime must ensure endTime differs from startTime (use sweepMinutes for 0 or 1440)");
      }
    }
    if (
      daylight.sweepMinutes !== undefined
      && (!Number.isFinite(daylight.sweepMinutes) || daylight.sweepMinutes < 0 || daylight.sweepMinutes > MAX_DAYLIGHT_SWEEP_MINUTES)
    ) {
      fail(`clocks.daylight.sweepMinutes must be in [0, ${MAX_DAYLIGHT_SWEEP_MINUTES}], got ${daylight.sweepMinutes}`);
    }
    if (daylight.minutesPerSec !== undefined) {
      if (!Number.isFinite(daylight.minutesPerSec) || daylight.minutesPerSec < 0 || daylight.minutesPerSec > MAX_DAYLIGHT_SWEEP_MINUTES) {
        fail(`clocks.daylight.minutesPerSec must be in [0, ${MAX_DAYLIGHT_SWEEP_MINUTES}], got ${daylight.minutesPerSec}`);
      } else if (shot.durationSec > 0 && daylight.minutesPerSec * shot.durationSec > MAX_DAYLIGHT_SWEEP_MINUTES) {
        fail(`clocks.daylight.minutesPerSec sweeps more than ${MAX_DAYLIGHT_SWEEP_MINUTES} minutes across ${shot.durationSec}s`);
      }
    }
  }

  const weather = clocks.weather;
  if (weather) {
    if (
      weather.speed !== undefined
      && (!Number.isFinite(weather.speed) || weather.speed <= 0 || weather.speed > MAX_SPEED_MULTIPLIER)
    ) {
      fail(`clocks.weather.speed must be in (0, ${MAX_SPEED_MULTIPLIER}], got ${weather.speed}`);
    }
    if (weather.states !== undefined) {
      if (!Array.isArray(weather.states) || weather.states.length === 0) {
        fail("clocks.weather.states must contain at least one weather state");
      } else {
        for (const state of weather.states) {
          if (!VALID_WEATHER_STATES.has(state)) {
            fail(`clocks.weather.states contains unknown state "${String(state)}"`);
          }
        }
      }
    }
    if (weather.windTurnDeg !== undefined && (!Number.isFinite(weather.windTurnDeg) || Math.abs(weather.windTurnDeg) > 720)) {
      fail(`clocks.weather.windTurnDeg must be in [-720, 720], got ${weather.windTurnDeg}`);
    }
  }
}

/** Validates one shot's metadata, clock, weather, timing and camera keyframes. */
export function validateLandingShot(shot: LandingShot): readonly string[] {
  const errors: string[] = [];
  const label = shot.id || "<missing-id>";
  const fail = (message: string): void => {
    errors.push(`${label}: ${message}`);
  };

  if (!SHOT_ID_RE.test(shot.id)) fail("id must be kebab-case ASCII (a-z, 0-9, hyphens)");
  if (!VALID_CITIES.has(shot.city)) fail(`unknown city "${shot.city}"`);
  if (!VALID_KINDS.has(shot.kind)) fail(`unknown kind "${shot.kind}"`);
  if (!VALID_TYPES.has(shot.shotType)) fail(`unknown shotType "${shot.shotType}"`);
  if (!VALID_LABELS.has(shot.shotLabel)) fail(`unknown shotLabel "${shot.shotLabel}"`);
  if (!shot.title.trim()) fail("title must be non-empty");
  if (!shot.location.trim()) fail("location must be non-empty");
  if (!shot.caption.trim()) fail("caption must be non-empty");

  if (!Number.isInteger(shot.seed) || shot.seed < 0) fail(`seed must be a non-negative integer, got ${shot.seed}`);
  if (!CLOCK_RE.test(shot.targetTime)) fail(`targetTime must be HH:MM (00:00..23:59), got "${shot.targetTime}"`);
  if (!Number.isFinite(shot.speed) || shot.speed <= 0 || shot.speed > MAX_SPEED_MULTIPLIER) {
    fail(`speed must be in (0, ${MAX_SPEED_MULTIPLIER}], got ${shot.speed}`);
  }
  if (!Number.isFinite(shot.lightingSweepMinutes) || shot.lightingSweepMinutes < 0 || shot.lightingSweepMinutes > MAX_DAYLIGHT_SWEEP_MINUTES) {
    fail(`lightingSweepMinutes must be in [0, ${MAX_DAYLIGHT_SWEEP_MINUTES}], got ${shot.lightingSweepMinutes}`);
  }
  validateShotClocks(shot, fail);
  if (!Number.isInteger(shot.settleTicks) || shot.settleTicks < 0) {
    fail(`settleTicks must be a non-negative integer, got ${shot.settleTicks}`);
  }
  if (!Number.isFinite(shot.durationSec) || shot.durationSec <= 0) {
    fail(`durationSec must be > 0, got ${shot.durationSec}`);
  }
  if (!Number.isInteger(shot.fps) || shot.fps < 1) {
    fail(`fps must be a positive integer, got ${shot.fps}`);
  }
  if (shot.captureFov !== undefined && (!Number.isFinite(shot.captureFov) || shot.captureFov < 15 || shot.captureFov > 120)) {
    fail(`captureFov must be in [15, 120], got ${shot.captureFov}`);
  }
  if (shot.av1Crf !== undefined && (!Number.isInteger(shot.av1Crf) || shot.av1Crf < 0 || shot.av1Crf > 63)) {
    fail(`av1Crf must be an integer in [0, 63], got ${shot.av1Crf}`);
  }
  if (shot.h264Crf !== undefined && (!Number.isInteger(shot.h264Crf) || shot.h264Crf < 0 || shot.h264Crf > 51)) {
    fail(`h264Crf must be an integer in [0, 51], got ${shot.h264Crf}`);
  }
  if (shot.portraitFocusX !== undefined && (!Number.isFinite(shot.portraitFocusX) || shot.portraitFocusX < 0 || shot.portraitFocusX > 100)) {
    fail(`portraitFocusX must be in [0, 100], got ${shot.portraitFocusX}`);
  }

  if (!shot.weather || !Array.isArray(shot.weather.pattern) || shot.weather.pattern.length === 0) {
    fail("weather.pattern must contain at least one condition");
  }
  const interval = shot.weather?.interval;
  if (interval === undefined || !Number.isFinite(interval) || interval <= 0) {
    fail(`weather.interval must be > 0, got ${String(interval)}`);
  }
  const chance = shot.weather?.chance;
  if (chance === undefined || !Number.isFinite(chance) || chance < 0 || chance > 100) {
    fail(`weather.chance must be in [0, 100], got ${String(chance)}`);
  }
  if (shot.weather.day !== undefined && (!Number.isInteger(shot.weather.day) || shot.weather.day < 0 || shot.weather.day > 364)) {
    fail(`weather.day must be an integer in [0, 364], got ${shot.weather.day}`);
  }

  if (!Number.isFinite(shot.dissolveMs) || shot.dissolveMs < 0) {
    fail(`dissolveMs must be >= 0, got ${shot.dissolveMs}`);
  }
  const timing = resolveLandingTiming(shot);
  if (!Number.isFinite(timing.holdMs) || timing.holdMs < MIN_HOLD_MS) {
    fail(`holdMs must be >= ${MIN_HOLD_MS} ms, got ${timing.holdMs} ms`);
  }
  if (shot.kind === "video") {
    if (timing.dissolveMs >= timing.durationMs) {
      fail(`dissolveMs (${timing.dissolveMs} ms) must be shorter than clip duration (${timing.durationMs} ms)`);
    }
    if (timing.tailMs < MIN_PLAYBACK_TAIL_MS) {
      fail(
        `holdMs (${timing.holdMs} ms) + dissolveMs (${timing.dissolveMs} ms) leaves ${timing.tailMs} ms tail `
        + `(minimum ${MIN_PLAYBACK_TAIL_MS} ms for ${timing.durationMs} ms clip)`,
      );
    }
  }

  if (shot.keyframes.length < 2) {
    fail("must declare at least 2 keyframes");
    return errors;
  }
  if (shot.keyframes[0]!.t !== 0) fail(`first keyframe must have t = 0, got ${shot.keyframes[0]!.t}`);
  if (shot.keyframes.at(-1)!.t !== 1) fail(`last keyframe must have t = 1, got ${shot.keyframes.at(-1)!.t}`);

  let keyframesValid = true;
  for (let i = 0; i < shot.keyframes.length; i++) {
    const kf = shot.keyframes[i]!;
    if (!Number.isFinite(kf.t) || kf.t < 0 || kf.t > 1) {
      fail(`keyframe ${i} has invalid t=${kf.t}`);
      keyframesValid = false;
    }
    if (i > 0 && kf.t <= shot.keyframes[i - 1]!.t) {
      fail(`keyframe ${i} t=${kf.t} must be strictly greater than previous t=${shot.keyframes[i - 1]!.t}`);
      keyframesValid = false;
    }
    if (!kf.anchor.every(Number.isFinite)) {
      fail(`keyframe ${i} anchor must have finite [x, y, z] coordinates`);
      keyframesValid = false;
    }
    if (!Number.isFinite(kf.yaw)) {
      fail(`keyframe ${i} yaw must be finite`);
      keyframesValid = false;
    }
    if (!Number.isFinite(kf.tilt) || kf.tilt <= 0 || kf.tilt >= Math.PI / 2) {
      fail(`keyframe ${i} tilt must be in (0, pi/2), got ${kf.tilt}`);
      keyframesValid = false;
    }
    if (!Number.isFinite(kf.zoom) || kf.zoom <= 0) {
      fail(`keyframe ${i} zoom must be > 0, got ${kf.zoom}`);
      keyframesValid = false;
    }
  }
  if (!keyframesValid) return errors;

  if (shot.lockedCamera) {
    if (shot.minWorldTravel !== 0) fail(`lockedCamera shot must have minWorldTravel = 0, got ${shot.minWorldTravel}`);
    const first = shot.keyframes[0]!;
    for (let i = 1; i < shot.keyframes.length; i++) {
      if (!sameKeyframePose(first, shot.keyframes[i]!)) {
        fail(`lockedCamera shot keyframe ${i} differs from keyframe 0`);
      }
    }
  } else {
    const travel = cameraPathDistance(shot.keyframes);
    if (travel < shot.minWorldTravel) {
      fail(`camera path travels ${travel.toFixed(1)}u < minWorldTravel ${shot.minWorldTravel}u`);
    }
    if (shot.durationSec > 0 && shot.fps >= 1) {
      const sample = cameraPath(shot.keyframes);
      const count = Math.max(1, Math.round(shot.durationSec * shot.fps) - 1);
      const poses = Array.from({ length: count + 1 }, (_, i) => sample(i / count));
      const steps = Array.from({ length: count }, (_, i) => {
        const [x, y, z] = poses[i]!.anchor;
        const [nx, ny, nz] = poses[i + 1]!.anchor;
        return Math.hypot(nx - x, ny - y, nz - z) + Math.abs(poses[i + 1]!.yaw - poses[i]!.yaw) * 100;
      });
      const peak = Math.max(...steps);
      if (peak > 0) {
        for (let i = 1; i < count; i++) {
          if (Math.abs(steps[i]! - steps[i - 1]!) >= MAX_STEP_JERK_RATIO * peak) {
            fail(`camera path jerks at frame ${i}`);
            break;
          }
        }
      }
    }
  }

  return errors;
}

/** Validates a full landing shot sequence, including uniqueness and per-shot constraints. */
export function validateLandingShots(shots: readonly LandingShot[]): readonly string[] {
  const errors: string[] = [];
  if (shots.length === 0) {
    errors.push("sequence: shot list must not be empty");
    return errors;
  }
  const seen = new Set<string>();
  for (const shot of shots) {
    if (seen.has(shot.id)) errors.push(`sequence: duplicate shot id "${shot.id}"`);
    seen.add(shot.id);
    errors.push(...validateLandingShot(shot));
  }
  return errors;
}

/** Throws an Error listing every sequence violation when the shot list is invalid. */
export function assertValidLandingShots(shots: readonly LandingShot[]): void {
  const errors = validateLandingShots(shots);
  if (errors.length > 0) {
    throw Error(`Invalid landing shot sequence (${errors.length} error${errors.length === 1 ? "" : "s"}):\n- ${errors.join("\n- ")}`);
  }
}

/**
 * Selects named shots from the canonical sequence. Fails on empty selectors or any unknown shot ID,
 * including mixed valid and misspelled names.
 */
export function selectLandingShots(
  shots: readonly LandingShot[],
  requestedIds: readonly string[] | null,
): readonly LandingShot[] {
  if (requestedIds === null) return shots;
  const cleaned = requestedIds.map((id) => id.trim()).filter(Boolean);
  if (cleaned.length === 0) {
    throw Error("Empty --shot selection. Pass one or more shot IDs (run --list to see valid IDs).");
  }
  const byId = new Map(shots.map((shot) => [shot.id, shot]));
  const unknown: string[] = [];
  const wanted = new Set<string>();
  for (const id of cleaned) {
    if (!byId.has(id)) {
      if (!unknown.includes(id)) unknown.push(id);
    } else {
      wanted.add(id);
    }
  }
  if (unknown.length > 0) {
    const available = shots.map((shot) => shot.id).join(", ");
    throw Error(`Unknown landing shot(s): ${unknown.join(", ")}. Available shots: ${available}`);
  }
  return shots.filter((shot) => wanted.has(shot.id));
}

/** Formats a compact multi-column summary of shots for fast CLI inspection. */
export function formatLandingShotTable(shots: readonly LandingShot[]): string {
  const lines = [
    "#  id                                city       label        dur   hold    fade   clocks                             keyframes  start -> end XYZ",
  ];
  for (let i = 0; i < shots.length; i++) {
    const shot = shots[i]!;
    const timing = resolveLandingTiming(shot);
    const clocks = resolveLandingClocks(shot);
    const first = shot.keyframes[0]!;
    const last = shot.keyframes.at(-1)!;
    const fmtVec = (v: readonly [number, number, number]): string => `[${v.join(",")}]`;
    const startClock = formatClockMinute(clocks.daylightStartMinute);
    const endClock = formatClockMinute(clocks.daylightStartMinute + clocks.daylightSweepMinutes);
    const weatherPart = clocks.weatherStates
      ? `wx ${clocks.weatherSpeed}x(${clocks.weatherStates.join(">")})`
      : `${shot.weather.pattern?.join("/") ?? "sun"}`;
    const clockSummary = `sim ${clocks.simulationSpeed}x ${startClock}->${endClock} ${weatherPart}`;
    lines.push([
      String(i + 1).padStart(2),
      shot.id.padEnd(33),
      shot.city.padEnd(10),
      shot.shotLabel.padEnd(12),
      `${shot.durationSec}s`.padEnd(5),
      `${timing.holdMs}ms`.padEnd(7),
      `${timing.dissolveMs}ms`.padEnd(6),
      clockSummary.padEnd(34),
      `${shot.keyframes.length}kf${shot.lockedCamera ? "(lock)" : ""}`.padEnd(10),
      `${fmtVec(first.anchor)} -> ${fmtVec(last.anchor)}`,
    ].join(" "));
  }
  return lines.join("\n");
}
