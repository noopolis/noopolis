import { liveCounts } from "./live-frame.js";

// Live indicators for the world toolbox: what the run looks like now, and how much
// each figure changed over the last simulated hour of the run.
export const WORLD_KPIS = [
  ["moving", "Travelling"],
  ["staying", "In place"],
  ["vehicles", "Vehicles"],
];
const WINDOW = 60;

export function frameKpis(frame) {
  return { ...liveCounts(frame), vehicles: frame.vehicles?.length ?? 0 };
}

// History entries carry the simulated minutes elapsed since the run started, so the
// window survives midnight. A restart or a new loop begins a fresh history.
export function recordKpis(history, frame) {
  const minute = frame.localMinute ?? frame.daylight?.minute;
  const last = history.at(-1);
  if (!Number.isFinite(minute) || (last && (frame.tick < last.tick || frame.loop !== last.loop))) history.length = 0;
  if (!Number.isFinite(minute)) return history;
  const prev = history.at(-1);
  if (prev?.tick === frame.tick) history.pop();
  const before = history.at(-1);
  const elapsed = before ? before.elapsed + ((minute - before.minute + 1440) % 1440) : 0;
  history.push({ tick: frame.tick, loop: frame.loop, minute, elapsed, values: frameKpis(frame) });
  while (history.length > 2 && history[1].elapsed <= elapsed - WINDOW) history.shift();
  return history;
}

// Change over the trailing window (up to one simulated hour), with the window it covers.
// Extrapolating a short window to an hour would turn a quarter-hour rush into a false rate.
export function kpiTrend(history, key) {
  const now = history.at(-1), then = history[0];
  const span = now && then ? now.elapsed - then.elapsed : 0;
  if (span < 5) return null;
  return { change: now.values[key] - then.values[key], minutes: Math.min(span, WINDOW) };
}

export function trendText(trend) {
  if (!trend) return "";
  const window = trend.minutes >= WINDOW ? "1h" : Math.round(trend.minutes) + "m";
  if (!trend.change) return "steady · " + window;
  return (trend.change > 0 ? "+" : "−") + Math.abs(trend.change) + " · " + window;
}

export function worldKpiPanel() {
  const element = document.createElement("dl");
  element.className = "world-kpis";
  const cells = new Map(WORLD_KPIS.map(([key, label]) => {
    const cell = document.createElement("div");
    cell.dataset.kpi = key;
    cell.innerHTML = "<dt>" + label + "</dt><dd><b></b><small></small></dd>";
    element.append(cell);
    return [key, { value: cell.querySelector("b"), trend: cell.querySelector("small") }];
  }));
  const history = [];
  return {
    element,
    update(frame) {
      recordKpis(history, frame);
      const values = frameKpis(frame);
      for (const [key, { value, trend: label }] of cells) {
        const text = String(values[key]), trend = kpiTrend(history, key), change = trendText(trend);
        if (value.textContent !== text) value.textContent = text;
        if (label.textContent !== change) label.textContent = change;
        const direction = trend?.change > 0 ? "up" : trend?.change < 0 ? "down" : "flat";
        if (label.dataset.direction !== direction) label.dataset.direction = direction;
      }
    },
  };
}
