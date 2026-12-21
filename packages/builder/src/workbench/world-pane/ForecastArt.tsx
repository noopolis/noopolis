// Drawings of the weather office pages, after the Design-Board's weather-study.jsx and systems.jsx (`RainChart`,
// `stations`): the hourly rain bars, the wind vane, and the readings the modern method took. Every mark is a value
// from the forecast; colours come from the stylesheet (styles/v33-forecast.css).
import * as React from "react";
import type { ModernForecast } from "@noopolis/model";

/** Chance of rain by hour as bars; with `rainAt`, a line where rain began (local minute). */
export function RainChart({ modern, rainAt }: { modern: ModernForecast; rainAt?: number | null }): React.JSX.Element {
  const first = modern.chances[0]?.hour ?? 11;
  const label = "Chance of rain by hour: " + modern.chances.map((c) => `${c.hour}:00 ${Math.round(c.chance * 100)}%`).join(", ");
  const x = (minute: number): number => 61 + ((minute / 60 - first) * 44);
  return (
    <svg viewBox="0 0 320 112" className="v33-fc-chart" role="img" aria-label={label}>
      {[0, 50, 100].map((y) => (
        <g key={y}>
          <text x="33" y={83 - y * 0.69} textAnchor="end">{y}%</text>
          <path d={`M39 ${79 - y * 0.69}H315`} className="v33-fc-grid" />
        </g>
      ))}
      {modern.chances.map((c, i) => {
        const h = Math.max(2, c.chance * 100 * 0.69);
        return (
          <g key={c.hour}>
            <rect x={50 + i * 44} y={79 - h} width="22" height={h} rx="3" className="v33-fc-bar" />
            <text x={61 + i * 44} y="98" textAnchor="middle">{c.hour}:00</text>
          </g>
        );
      })}
      {rainAt != null && rainAt >= first * 60 && rainAt <= (first + modern.chances.length) * 60 && (
        <path d={`M${x(rainAt)} 9V82`} className="v33-fc-observed" />
      )}
    </svg>
  );
}

/** The ancient method's wind vane: the arrow points where the wind comes from. */
export function Vane({ from, wind, sky }: { from: number; wind: string; sky: string }): React.JSX.Element {
  return (
    <div className="v33-fc-art" data-method="ancient">
      <svg viewBox="0 0 148 116" aria-hidden="true">
        <g className="v33-fc-vane">
          <circle cx="74" cy="58" r="44" /><circle cx="74" cy="58" r="33" opacity=".6" />
          {Array.from({ length: 16 }, (_, i) => <path key={i} transform={`rotate(${i * 22.5} 74 58)`} d="M74 14v7" />)}
          {!Number.isNaN(from) && <path transform={`rotate(${from} 74 58)`} d="M74 96V20M74 20l-9 13M74 20l9 13" className="v33-fc-arrow" />}
        </g>
      </svg>
      <strong>{wind}<small>{sky}</small></strong>
    </div>
  );
}

/** The modern method's readings at 10:45: air temperature, humidity and cloud, as the board's station markers. */
export function Stations({ readings }: { readings: { label: string; value: string }[] }): React.JSX.Element {
  const spots = [[48, 40], [149, 70], [247, 46]] as const;
  return (
    <div className="v33-fc-art" data-method="modern">
      <svg viewBox="0 0 320 116" role="img" aria-label={readings.map((r) => `${r.label} ${r.value}`).join(", ")}>
        {readings.slice(0, 3).map((r, i) => {
          const [x, y] = spots[i] ?? [0, 0];
          return (
            <g key={r.label}>
              <circle cx={x} cy={y} r={29 + i * 6} className="v33-fc-reach" />
              <circle cx={x} cy={y} r="5" className="v33-fc-station" />
              <text x={x + 9} y={y - 10}>{r.value}</text>
              <text x={x + 9} y={y + 20} className="v33-fc-station-label">{r.label}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
