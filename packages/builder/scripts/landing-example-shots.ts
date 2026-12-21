// Runnable example shots demonstrating independent simulation, daylight and weather rates.
// Kept separate from LANDING_SHOTS so default website builds and production captures stay reproducible.
import { DEFAULT_DISSOLVE_MS, type LandingShot } from "./landing-shot-types.ts";

export const LANDING_EXAMPLE_SHOTS: readonly LandingShot[] = [
  {
    id: "berlin-friedrichstrasse-dusk-rain",
    city: "berlin",
    kind: "video",
    shotType: "street",
    shotLabel: "Street pass",
    title: "Berlin",
    location: "Friedrichstraße S-Bahn",
    caption: "Ordinary-speed S-Bahn platform view as afternoon shifts through golden dusk into dark night under a passing rain shower.",
    seed: 42,
    // Seek the city simulation to morning rush hour so S-Bahn trains run at ordinary 1x speed.
    targetTime: "08:01",
    speed: 1,
    lightingSweepMinutes: 0,
    clocks: {
      simulationSpeed: 1,
      daylight: {
        startTime: "16:30",
        endTime: "20:30",
      },
      weather: {
        speed: 12,
        states: ["sun", "cloud", "rain", "cloud"],
        windTurnDeg: 28,
      },
    },
    lockedCamera: true,
    captureFov: 49,
    settleTicks: 12,
    durationSec: 12,
    fps: 24,
    dissolveMs: DEFAULT_DISSOLVE_MS,
    weather: { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0, day: 100 },
    keyframes: [
      { t: 0, anchor: [-306.12, 4.1, -84.02], yaw: 1.31, tilt: 0.015, zoom: 65 },
      { t: 1, anchor: [-306.12, 4.1, -84.02], yaw: 1.31, tilt: 0.015, zoom: 65 },
    ],
    expectLightChange: true,
    minWorldTravel: 0,
    expectVehicle: true,
    expectTrainStation: false,
    av1Crf: 42,
    h264Crf: 29,
  },
];
