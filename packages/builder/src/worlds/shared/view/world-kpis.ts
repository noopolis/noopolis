// @ts-nocheck
import { liveCounts } from "../../contract/live-frame.ts";

// Live indicators for the world toolbox: what the run looks like now, how much each
// figure changed over the last simulated hour, and, expanded, each figure over the run.
export const WORLD_KPIS = [
  ["moving", "Travelling"],
  ["staying", "In place"],
  ["vehicles", "Vehicles"],
];
const WINDOW = 60, TIMELINE = 24 * 60;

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

// The whole run at one point per simulated minute, for the expanded charts. It follows
// the same restarts as the trend history and keeps the last simulated day.
export function recordTimeline(timeline, history) {
  const now = history.at(-1);
  if (!now) return (timeline.length = 0, timeline);
  const last = timeline.at(-1);
  if (last && now.elapsed < last.elapsed) timeline.length = 0;
  const point = { elapsed: now.elapsed, minute: now.minute, values: now.values };
  if (timeline.at(-1)?.elapsed === now.elapsed) timeline[timeline.length - 1] = point;
  else timeline.push(point);
  while (timeline.length > 2 && timeline[0].elapsed < now.elapsed - TIMELINE) timeline.shift();
  return timeline;
}

// Change over the trailing window (up to one simulated hour), with the window it covers.
// Extrapolating a short window to an hour would turn a quarter-hour rush into a false rate.
export function kpiTrend(history, key) {
  const now = history.at(-1), then = history[0];
  const span = now && then ? now.elapsed - then.elapsed : 0;
  if (span < 5) return null;
  return { change: now.values[key] - then.values[key], minutes: Math.min(span, WINDOW) };
}

export function changeText(trend) {
  if (!trend) return "–";
  if (!trend.change) return "±0";
  return (trend.change > 0 ? "+" : "−") + Math.abs(trend.change);
}

export function windowText(trend) {
  if (!trend) return "Change appears after a few minutes";
  return "Change over the last " + (trend.minutes >= WINDOW ? "hour" : Math.round(trend.minutes) + " min");
}

const clock = minute => String(Math.floor(minute / 60) % 24).padStart(2, "0") + ":" + String(Math.floor(minute % 60)).padStart(2, "0");

// One series as a filled line on a fixed 0..max scale, so a flat line means a steady figure.
export function sparkPath(points, key, width, height) {
  if (!points.length) return { line: "", area: "", max: 0 };
  const max = Math.max(1, ...points.map(p => p.values[key]));
  const first = points[0].elapsed, span = Math.max(1, points.at(-1).elapsed - first);
  const xy = points.map(p => [((p.elapsed - first) / span) * width, height - 2 - (p.values[key] / max) * (height - 4)]);
  if (xy.length === 1) xy.push([width, xy[0][1]]);
  const line = xy.map(([x, y], i) => (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1)).join("");
  return { line, area: line + "L" + width + " " + height + "L0 " + height + "Z", max, end: xy.at(-1) };
}

// The expanded choice outlives a remount of the world view.
let trendsOpen = false;
export function worldKpiPanel() {
  const element = document.createElement("div");
  element.className = "world-kpis-block";
  element.innerHTML = '<dl class="world-kpis"></dl><div class="world-kpis-foot"><span></span>' +
    '<button type="button" class="world-kpis-expand" aria-expanded="false">Trends</button></div>';
  const list = element.querySelector("dl"), caption = element.querySelector(".world-kpis-foot span"),
    toggle = element.querySelector("button");
  const cells = new Map(WORLD_KPIS.map(([key, label]) => {
    const cell = document.createElement("div");
    cell.dataset.kpi = key;
    cell.innerHTML = "<dt>" + label + "</dt><dd><b></b><small></small>" +
      '<svg class="world-kpi-chart" viewBox="0 0 200 44" preserveAspectRatio="none" aria-hidden="true"><path class="area"/><path class="line"/></svg>' +
      '<span class="world-kpi-range"></span></dd>';
    list.append(cell);
    return [key, { value: cell.querySelector("b"), trend: cell.querySelector("small"), chart: cell.querySelector("svg"),
      range: cell.querySelector(".world-kpi-range") }];
  }));
  const history = [], timeline = [];
  let expanded = false, latest;
  function expand(on) {
    expanded = on;
    trendsOpen = on;
    list.classList.toggle("expanded", on);
    toggle.setAttribute("aria-expanded", String(on));
    toggle.textContent = on ? "Less" : "Trends";
    if (on && latest) charts();
  }
  function charts() {
    const from = timeline[0], to = timeline.at(-1);
    for (const [key, { chart, range }] of cells) {
      const { line, area, max } = sparkPath(timeline, key, 200, 44);
      chart.querySelector(".line").setAttribute("d", line);
      chart.querySelector(".area").setAttribute("d", area);
      range.textContent = from ? clock(from.minute) + " – " + clock(to.minute) + " · peak " + max : "";
    }
  }
  toggle.addEventListener("click", () => expand(!expanded));
  if (trendsOpen) expand(true);
  return {
    element,
    update(frame) {
      recordKpis(history, frame);
      recordTimeline(timeline, history);
      latest = frame;
      const values = frameKpis(frame);
      let window = null;
      for (const [key, { value, trend: label }] of cells) {
        const text = String(values[key]), trend = kpiTrend(history, key), change = changeText(trend);
        window ??= trend;
        if (value.textContent !== text) value.textContent = text;
        if (label.textContent !== change) label.textContent = change;
        const direction = trend?.change > 0 ? "up" : trend?.change < 0 ? "down" : "flat";
        if (label.dataset.direction !== direction) label.dataset.direction = direction;
      }
      const text = windowText(window);
      if (caption.textContent !== text) caption.textContent = text;
      if (expanded) charts();
    },
  };
}
