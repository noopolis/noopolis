// The verdict of a headless simulation check: each check passes or fails on the evidence a run gathered. Pure, so the
// failures a broken scene must cause (a blank canvas, a frozen clock, the wrong event, a console error) are tested
// without a browser (simulation-verdict.test.ts).
import type { Variety } from "./png-stats.ts";

export interface Evidence {
  project: { expected: string; loaded: string | undefined; residents: number | undefined; expectedResidents: number };
  canvas: { width: number; height: number };
  // The world pane before the event and inside it, and the share of its pixels that changed between them.
  frames: { before: Variety; event: Variety; changed: number };
  // The ticks the run stepped to and those the dock and world showed, with the clock labels shown and expected.
  ticks: { requested: number[]; shown: number[]; clocks: string[]; expectedClocks: string[] };
  // The requested event: who does what, and when the event frame is taken.
  event: { act: string; people: string[]; at: string };
  // Who was drawn doing what, by person id, before, during and after the event.
  samples: { before: Record<string, string>; during: Record<string, string>; after: Record<string, string> };
  // The event framed close on the residents: what each is drawn doing and how tall they stand on screen (CSS px).
  close: { acts: Record<string, string>; pixels: Record<string, number>; at: Record<string, number[]> };
  errors: { console: string[]; page: string[]; requests: string[]; http: string[]; contextLost: number };
}
export interface Check { name: string; pass: boolean; detail: string }

// A drawn scene has many colours and real contrast; a cleared or single-colour canvas has neither.
export const MIN_COLORS = 64, MIN_LUMINANCE_SD = 6, MIN_CHANGED = 0.0005;
// A body this tall draws its close model: hands, arms and face read, so a clap does (robot-body-render.ts closeHeight).
export const MIN_ACT_PIXELS = 64;
// Two people closer than this in the scene stand in one another: one hides the other from any camera.
export const MIN_APART = 0.2;

const drawn = (v: Variety): boolean => v.width > 0 && v.height > 0 && v.colors >= MIN_COLORS && v.luminanceSd >= MIN_LUMINANCE_SD;
const describe = (v: Variety): string => `${v.width}x${v.height}, ${v.colors} colours, brightness spread ${v.luminanceSd.toFixed(1)}`;

export function judge(e: Evidence): Check[] {
  const { act, people } = e.event;
  const doing = (sample: Record<string, string>): string[] => people.filter((p) => sample[p] === act);
  const errors = [...e.errors.console.map((m) => "console: " + m), ...e.errors.page.map((m) => "page: " + m),
    ...e.errors.requests.map((m) => "request: " + m), ...e.errors.http.map((m) => "http: " + m),
    ...(e.errors.contextLost ? [`WebGL context lost ${e.errors.contextLost} times`] : [])];
  const stacked = people.flatMap((p, i) => people.slice(i + 1).flatMap((q) => {
    const a = e.close.at[p], b = e.close.at[q];
    return a && b && Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[2] ?? 0) - (b[2] ?? 0)) < MIN_APART ? [`${p} and ${q}`] : [];
  }));
  const increasing = e.ticks.shown.every((t, i) => i === 0 || t > (e.ticks.shown[i - 1] ?? Infinity));
  return [
    { name: "project loaded", pass: e.project.loaded === e.project.expected && e.project.residents === e.project.expectedResidents,
      detail: `loaded ${String(e.project.loaded)} with ${String(e.project.residents)} residents; expected ${e.project.expected} with ${e.project.expectedResidents}` },
    { name: "canvas visible", pass: e.canvas.width > 0 && e.canvas.height > 0, detail: `${e.canvas.width}x${e.canvas.height}` },
    { name: "scene drawn", pass: drawn(e.frames.before) && drawn(e.frames.event),
      detail: `before ${describe(e.frames.before)}; event ${describe(e.frames.event)}` },
    { name: "scene changed", pass: e.frames.changed >= MIN_CHANGED, detail: `${(e.frames.changed * 100).toFixed(2)}% of pixels changed` },
    { name: "clock advanced", pass: increasing && e.ticks.shown.join() === e.ticks.requested.join() && e.ticks.clocks.join() === e.ticks.expectedClocks.join(),
      detail: `ticks ${e.ticks.shown.join(", ")} (wanted ${e.ticks.requested.join(", ")}); clock ${e.ticks.clocks.join(", ")} (wanted ${e.ticks.expectedClocks.join(", ")})` },
    { name: "event shown", pass: people.length > 0 && doing(e.samples.during).length === people.length,
      detail: `at ${e.event.at}: ${people.map((p) => `${p} ${e.samples.during[p] ?? "not drawn"}`).join(", ")}; wanted ${act}` },
    { name: "quiet before and after", pass: doing(e.samples.before).length === 0 && doing(e.samples.after).length === 0,
      detail: `before: ${doing(e.samples.before).join(", ") || "none"} ${act}; after: ${doing(e.samples.after).join(", ") || "none"} ${act}` },
    { name: "act legible", pass: people.length > 0 && stacked.length === 0
        && people.every((p) => e.close.acts[p] === act && (e.close.pixels[p] ?? 0) >= MIN_ACT_PIXELS),
      detail: `close frame: ${people.map((p) => `${p} ${e.close.acts[p] ?? "not drawn"} at ${e.close.pixels[p] ?? 0} px`).join(", ")}; ` +
        `on one spot: ${stacked.join(", ") || "none"}; wanted ${act} at ${MIN_ACT_PIXELS} px or more, each on their own spot` },
    { name: "no errors", pass: errors.length === 0, detail: errors.slice(0, 10).join(" | ") || "none" },
  ];
}
