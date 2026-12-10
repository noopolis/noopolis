// Sky illustrations: the weather and day-and-night cards, and the live sky dial that shows the hour, the sun or
// moon and the weather at a glance. A sundial face suits skins from before clocks. Looks only: the caller passes
// what the simulation observed and nothing here keeps time.
import * as React from "react";

export interface SkyState { minute: number; cloud: number; rain: number; wind: number }
export type DialFace = "dial" | "sundial";

const clamp = (n: number): number => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
// 0 at midnight, .5 at noon; the sun is up between six and eighteen.
const dayPart = (minute: number): number => (((minute % 1440) + 1440) % 1440) / 1440;

// Sky colours, top and horizon, blended across the day.
const stops: readonly (readonly [number, string, string])[] = [
  [0, "#0d1530", "#1d2a4a"], [0.22, "#1a2246", "#3a3560"], [0.27, "#3f5a8f", "#e59a6a"], [0.33, "#4f8fc4", "#a9d3e6"],
  [0.67, "#4f8fc4", "#a9d3e6"], [0.73, "#4b4a86", "#e78a62"], [0.79, "#1a2246", "#3a3560"], [1, "#0d1530", "#1d2a4a"],
];
function mix(a: string, b: string, t: number): string {
  const n = (h: string, i: number): number => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return "#" + [0, 1, 2].map((i) => Math.round(n(a, i) + (n(b, i) - n(a, i)) * t).toString(16).padStart(2, "0")).join("");
}
export function skyColors(minute: number): [string, string] {
  const t = dayPart(minute);
  for (let i = 1; i < stops.length; i++) {
    const [at, top, low] = stops[i]!, [was, top0, low0] = stops[i - 1]!;
    if (t <= at) { const k = (t - was) / (at - was || 1); return [mix(top0, top, k), mix(low0, low, k)]; }
  }
  return ["#0d1530", "#1d2a4a"];
}

function Cloud({ x, y, s, opacity, fill = "#e9eef2" }: { x: number; y: number; s: number; opacity: number; fill?: string }): React.JSX.Element {
  return <g opacity={opacity} transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-9 4H9A4.5 4.5 0 0 0 8 -4.6A6 6 0 0 0 -3.6 -5.2A5 5 0 0 0 -9 4Z" fill={fill} />
  </g>;
}

function Rain({ x, y, amount, color = "#9cc9ec" }: { x: number; y: number; amount: number; color?: string }): React.JSX.Element | null {
  const drops = Math.round(clamp(amount) * 5);
  if (!drops) return null;
  return <g stroke={color} strokeWidth="1.3" strokeLinecap="round">
    {Array.from({ length: drops }, (_, i) => {
      const dx = x - 8 + i * 4;
      return <line key={i} x1={dx} y1={y + (i % 2) * 2} x2={dx - 1.6} y2={y + 4.5 + (i % 2) * 2} />;
    })}
  </g>;
}

function Wind({ x, y, amount }: { x: number; y: number; amount: number }): React.JSX.Element | null {
  if (clamp(amount) < 0.35) return null;
  return <g fill="none" stroke="#d7e3e8" strokeWidth="1.2" strokeLinecap="round" opacity={0.4 + clamp(amount) * 0.5}>
    <path d={`M${x - 8} ${y}H${x + 4}A2.4 2.4 0 1 0 ${x + 2} ${y - 3.6}`} />
    <path d={`M${x - 10} ${y + 4}H${x + 7}A2 2 0 1 1 ${x + 5.5} ${y + 7.2}`} />
  </g>;
}

// The live dial: a round window on the sky with the sun or moon on its arc and the weather in front.
export function SkyDial({ state, face = "dial", size = 36 }: { state: SkyState; face?: DialFace; size?: number }): React.JSX.Element {
  const t = dayPart(state.minute), day = t >= 0.25 && t <= 0.75;
  // The body crosses the upper half of the dial: rising on the left, setting on the right.
  const arc = day ? (t - 0.25) / 0.5 : ((t + 0.25) % 1) / 0.5;
  const angle = Math.PI * (1 - arc), bx = 20 + Math.cos(angle) * 12, by = 23 - Math.sin(angle) * 12;
  const id = React.useId().replace(/:/g, "");
  const cloud = clamp(state.cloud), rain = clamp(state.rain);
  if (face === "sundial") return <Sundial state={state} size={size} id={id} day={day} arc={arc} />;
  const [top, low] = skyColors(state.minute);
  return <svg className="sky-dial" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
    <defs>
      <linearGradient id={id + "sky"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={top} /><stop offset="1" stopColor={low} /></linearGradient>
      <clipPath id={id + "clip"}><circle cx="20" cy="20" r="18" /></clipPath>
    </defs>
    <g clipPath={`url(#${id}clip)`}>
      <rect width="40" height="40" fill={`url(#${id}sky)`} />
      {!day && [[9, 9], [28, 7], [31, 15], [14, 15]].map(([x, y]) => <circle key={x} cx={x} cy={y} r=".7" fill="#e8ecff" opacity={0.7 * (1 - cloud)} />)}
      {day ? <g><circle cx={bx} cy={by} r="6.5" fill="#ffd36e" opacity=".25" /><circle cx={bx} cy={by} r="4.2" fill="#ffd36e" /></g>
        : <path d={`M${bx + 1.5} ${by - 4.2}A4.4 4.4 0 1 0 ${bx + 1.5} ${by + 4.2}A3.4 3.4 0 1 1 ${bx + 1.5} ${by - 4.2}Z`} fill="#eef0ff" />}
      <rect y="25" width="40" height="15" fill={day ? "#2f4b3c" : "#16231d"} />
      <path d="M0 26Q10 22 20 25T40 24V40H0Z" fill={day ? "#3c5d48" : "#1c2c24"} />
      {cloud > 0.2 && <Cloud x={14} y={13} s={0.85} opacity={0.35 + cloud * 0.6} fill={rain > 0.05 ? "#b8c2cb" : "#eef2f4"} />}
      {cloud > 0.55 && <Cloud x={27} y={17} s={0.65} opacity={0.3 + cloud * 0.5} fill={rain > 0.05 ? "#9ea9b3" : "#e3e9ec"} />}
      <Rain x={17} y={19} amount={rain} />
      <Wind x={24} y={27} amount={state.wind} />
    </g>
    <circle cx="20" cy="20" r="18" fill="none" stroke="rgb(255 255 255 / 0.18)" />
  </svg>;
}

// A Roman sundial: a stone half-bowl with hour lines, a gnomon and the shadow the sun casts. At night the
// stone darkens and the moon stands over it.
function Sundial({ state, size, id, day, arc }: { state: SkyState; size: number; id: string; day: boolean; arc: number }): React.JSX.Element {
  const cloud = clamp(state.cloud), rain = clamp(state.rain), lit = day ? 1 - cloud * 0.6 : 0;
  // The shadow points away from the sun along the dial's hour lines.
  const shadow = Math.PI * arc, sx = 20 + Math.cos(shadow) * 13, sy = 26 - Math.sin(shadow) * 13;
  const hours = Array.from({ length: 11 }, (_, i) => Math.PI * (i + 1) / 12);
  return <svg className="sky-dial sundial" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
    <defs><linearGradient id={id + "stone"} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor={day ? "#ead6aa" : "#6f6656"} /><stop offset="1" stopColor={day ? "#b89a6a" : "#4a4337"} />
    </linearGradient></defs>
    <circle cx="20" cy="20" r="18" fill={day ? "#2b3a40" : "#151b28"} />
    {!day && <path d="M31 6A4 4 0 1 0 31 14A3 3 0 1 1 31 6Z" fill="#eef0ff" />}
    {day && <circle cx="31" cy="9" r="3.4" fill="#ffd36e" opacity={0.35 + lit * 0.65} />}
    <path d="M5 26A15 15 0 0 1 35 26Z" fill={`url(#${id}stone)`} />
    <g stroke={day ? "#7d6646" : "#36302a"} strokeWidth=".8" strokeLinecap="round">
      {hours.map((a) => <line key={a} x1={20 + Math.cos(a) * 5} y1={26 - Math.sin(a) * 5} x2={20 + Math.cos(a) * 13.5} y2={26 - Math.sin(a) * 13.5} />)}
    </g>
    {day && <line x1="20" y1="26" x2={sx} y2={sy} stroke="#3b2f22" strokeWidth="2" strokeLinecap="round" opacity={0.25 + lit * 0.6} />}
    <path d="M18.6 26L20 14L21.4 26Z" fill={day ? "#8a6b43" : "#3a332b"} />
    <rect x="4" y="26" width="32" height="3.2" rx="1" fill={day ? "#a7895c" : "#433c31"} />
    <rect x="9" y="29" width="22" height="4" rx="1" fill={day ? "#8f7550" : "#38322a"} />
    {cloud > 0.45 && <Cloud x={12} y={10} s={0.7} opacity={0.4 + cloud * 0.5} fill={rain > 0.05 ? "#a9b2ba" : "#e9eef2"} />}
    <Rain x={14} y={15} amount={rain} />
    <circle cx="20" cy="20" r="18" fill="none" stroke="rgb(255 255 255 / 0.16)" />
  </svg>;
}

// The dock illustrations of the two sky packages.
export function SkyArt({ kind }: { kind: "weather" | "daylight" }): React.JSX.Element {
  const id = React.useId().replace(/:/g, "");
  if (kind === "weather") return <svg viewBox="0 0 56 56" aria-hidden="true">
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3f6f98" /><stop offset="1" stopColor="#8fbcd6" /></linearGradient></defs>
    <rect width="56" height="56" fill={`url(#${id})`} />
    <circle cx="36" cy="18" r="9" fill="#ffd36e" opacity=".3" /><circle cx="36" cy="18" r="6" fill="#ffd36e" />
    <Cloud x={25} y={26} s={1.5} opacity={1} fill="#f1f4f6" />
    <Cloud x={38} y={32} s={1} opacity={0.9} fill="#c9d3da" />
    <Rain x={26} y={35} amount={1} color="#e3f1fb" />
    <path d="M0 46Q14 42 28 45T56 44V56H0Z" fill="#3c5d48" />
    <path d="M6 50H22M30 51H44" stroke="#9cc9ec" strokeWidth="1.4" strokeLinecap="round" opacity=".7" />
  </svg>;
  return <svg viewBox="0 0 56 56" aria-hidden="true">
    <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor="#4f8fc4" /><stop offset=".5" stopColor="#e78a62" /><stop offset=".56" stopColor="#3a3560" /><stop offset="1" stopColor="#0d1530" />
    </linearGradient></defs>
    <rect width="56" height="56" fill={`url(#${id})`} />
    <path d="M8 40A20 20 0 0 1 48 40" fill="none" stroke="rgb(255 255 255 / 0.35)" strokeWidth="1" strokeDasharray="2 3" />
    <circle cx="14" cy="24" r="8" fill="#ffd36e" opacity=".3" /><circle cx="14" cy="24" r="5.4" fill="#ffd36e" />
    <path d="M45 18A5.6 5.6 0 1 0 45 29A4.3 4.3 0 1 1 45 18Z" fill="#eef0ff" />
    {[[36, 12], [50, 9], [40, 26], [52, 33]].map(([x, y]) => <circle key={x} cx={x} cy={y} r=".9" fill="#e8ecff" />)}
    <path d="M0 42Q14 38 28 41T56 40V56H0Z" fill="#2c4537" />
    <path d="M0 47Q18 44 32 47T56 46V56H0Z" fill="#203328" />
  </svg>;
}
