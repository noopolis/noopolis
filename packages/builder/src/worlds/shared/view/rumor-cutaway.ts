// Draws one moment of a lockdown rumor replay on a 2D canvas: Palacio Raggio as a cutaway (floors 1 to 6 over the
// ground floor, stairs A and B, the courtyard), the street with the Dia queue, the building chat, every resident as a
// dot coloured by what they know, and a fading line for each time someone was told. Pure drawing: the moment comes
// from `replayAt` in the model.
import {
  flatCenter, replayAt, rumorAddressId, SECTION_COURTYARD, SECTION_STAIRS, SECTION_STREET,
  type RumorReplayIndex, type TickedRumorEvent,
} from "@noopolis/model";

const STATE_COLORS = ["#9a9a9a", "#f2a600", "#ec4647", "#7d4b4b"] as const;
const STATE_WORDS = ["never heard it", "heard it", "repeating it", "stopped"] as const;
const INK = "#f2f2f2", MUTED = "#a8a8a8", LINE = "rgba(255,255,255,0.22)";
const TRAIL = 6;
// The chat box, in section units, above the street.
const CHAT = { x: 17.6, y: 3.4, w: 4.2, h: 3.7 } as const;

interface Frame { scale: number; ox: number; oy: number }

const sx = (f: Frame, x: number): number => f.ox + x * f.scale;
const sy = (f: Frame, y: number): number => f.oy - y * f.scale;

/** Where resident `i` stands at fractional tick `tick`, eased between two recorded frames. */
function positionAt(index: RumorReplayIndex, i: number, tick: number): [number, number] {
  const { frames, ticks } = index.replay, t = Math.max(0, Math.min(ticks - 1, Math.floor(tick)));
  const a = frames[t] ?? [], b = frames[Math.min(ticks - 1, t + 1)] ?? a, k = Math.min(1, (tick - t) * 1.6);
  const ax = a[i * 2] ?? 0, ay = a[i * 2 + 1] ?? 0, bx = b[i * 2] ?? ax, by = b[i * 2 + 1] ?? ay;
  return [ax + (bx - ax) * k, ay + (by - ay) * k];
}

function drawBuilding(ctx: CanvasRenderingContext2D, f: Frame): void {
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 1;
  ctx.fillStyle = "rgba(255,255,255,0.04)";
  ctx.fillRect(sx(f, 0.2), sy(f, 7), 16.4 * f.scale, 7 * f.scale);
  for (let floor = 0; floor <= 7; floor++) {
    ctx.beginPath();
    ctx.moveTo(sx(f, 0.2), sy(f, floor));
    ctx.lineTo(sx(f, 16.6), sy(f, floor));
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  for (const x of [SECTION_STAIRS.a, SECTION_STAIRS.b]) ctx.fillRect(sx(f, x - 0.55), sy(f, 7), 1.1 * f.scale, 7 * f.scale);
  ctx.fillStyle = "rgba(120,170,120,0.16)";
  ctx.fillRect(sx(f, SECTION_COURTYARD.from), sy(f, 1), (SECTION_COURTYARD.to - SECTION_COURTYARD.from) * f.scale, f.scale);
  ctx.font = `${Math.max(10, f.scale * 0.32)}px system-ui, sans-serif`;
  ctx.fillStyle = MUTED;
  ctx.textAlign = "center";
  ctx.fillText("stair A", sx(f, SECTION_STAIRS.a), sy(f, 7.12));
  ctx.fillText("stair B", sx(f, SECTION_STAIRS.b), sy(f, 7.12));
  ctx.fillText("courtyard", sx(f, (SECTION_COURTYARD.from + SECTION_COURTYARD.to) / 2), sy(f, 1.12));
  ctx.fillText("Dia queue", sx(f, SECTION_STREET.line + 1.4), sy(f, 1.12));
  ctx.textAlign = "left";
  for (let floor = 1; floor <= 6; floor++) for (const letter of ["A", "B", "C", "D", "E", "F"]) {
    const [cx, cy] = flatCenter(`${floor}${letter}`, floor);
    ctx.fillText(`${floor}${letter}`, sx(f, cx - 0.6), sy(f, cy + 0.3));
  }
  ctx.beginPath();
  ctx.moveTo(sx(f, 16.8), sy(f, 0));
  ctx.lineTo(sx(f, 22), sy(f, 0));
  ctx.stroke();
}

function drawChat(ctx: CanvasRenderingContext2D, f: Frame, index: RumorReplayIndex, recent: readonly { event: TickedRumorEvent; age: number }[]): void {
  const { x, y, w, h } = CHAT;
  ctx.fillStyle = "rgba(37,125,224,0.16)";
  ctx.strokeStyle = "rgba(37,125,224,0.6)";
  ctx.beginPath();
  ctx.roundRect(sx(f, x), sy(f, y + h), w * f.scale, h * f.scale, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = `600 ${Math.max(11, f.scale * 0.34)}px system-ui, sans-serif`;
  ctx.fillText(index.replay.condition.chat === "off" ? "No building chat" : index.replay.condition.chat === "group" ? "Building group chat" : "Chat: private forwards",
    sx(f, x + 0.2), sy(f, y + h - 0.45));
  ctx.font = `${Math.max(10, f.scale * 0.3)}px system-ui, sans-serif`;
  const posts = recent.filter((r) => r.event.kind === "rumor.chat-post").slice(-5);
  posts.forEach((p, n) => {
    const name = index.replay.residents.find((r) => r.id === p.event.source)?.name.split(" ")[0] ?? "";
    ctx.fillStyle = `rgba(242,242,242,${1 - p.age / (TRAIL + 1)})`;
    ctx.fillText(`${name}: Dia is out of toilet paper!`, sx(f, x + 0.2), sy(f, y + h - 1.05 - n * 0.5));
  });
}

/** Draws the moment at fractional tick `tick` into a canvas of `width` by `height` CSS pixels. */
export function drawRumorMoment(ctx: CanvasRenderingContext2D, index: RumorReplayIndex, tick: number, width: number, height: number): void {
  const moment = replayAt(index, tick, TRAIL), head = 58, foot = 40;
  const scale = Math.min(width / 22.4, (height - head - foot) / 7.6);
  const f: Frame = { scale, ox: (width - 22 * scale) / 2, oy: head + 7.3 * scale };
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "rgba(16,16,18,0.86)";
  ctx.beginPath();
  ctx.roundRect(0, 0, width, height, 12);
  ctx.fill();

  ctx.fillStyle = INK;
  ctx.font = "600 22px system-ui, sans-serif";
  ctx.fillText(moment.clock, 16, 32);
  ctx.font = "14px system-ui, sans-serif";
  ctx.fillStyle = MUTED;
  const { k, chat } = index.replay.condition;
  const mode = chat === "off" ? "no chat" : chat === "group" ? "group chat" : "chat forwards";
  const label = k === "recorded" ? "Recorded decisions" : `k = ${k}`;
  const warning = index.replay.warning ?? "modeled, not validated";
  ctx.fillText(`Palacio Raggio · ${label}, ${mode} · ${index.replay.seed} · ${warning}`, 16, 50, Math.max(1, width - 510));
  ctx.textAlign = "right";
  ctx.fillStyle = INK;
  ctx.fillText(`Heard it ${moment.heard} of ${index.people} · repeating ${moment.repeating} · Dia shelf ${moment.stock} packs`, width - 16, 32);
  ctx.textAlign = "left";
  let lx = width - 16 - 4 * 118;
  STATE_WORDS.forEach((word, s) => {
    ctx.fillStyle = STATE_COLORS[s] ?? MUTED;
    ctx.beginPath();
    ctx.arc(lx + 5, 46, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = MUTED;
    ctx.fillText(word, lx + 14, 50);
    lx += 118;
  });

  drawBuilding(ctx, f);
  drawChat(ctx, f, index, moment.recent);
  const at = new Map(index.replay.residents.map((r, i) => [r.id, i]));
  const pos = (id: string): [number, number] | undefined => {
    const i = at.get(rumorAddressId(id));
    return i === undefined ? undefined : positionAt(index, i, tick);
  };
  for (const { event, age } of moment.recent) {
    if (event.kind !== "rumor.exposure") continue;
    const to = pos(event.target), alpha = 1 - (age + (tick % 1)) / (TRAIL + 1);
    const from = event.payload["channel"] === "chat" ? [CHAT.x, CHAT.y + CHAT.h / 2] as const : pos(event.source);
    if (!to || !from || alpha <= 0) continue;
    ctx.strokeStyle = `rgba(236,70,71,${alpha.toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx(f, from[0]), sy(f, from[1]));
    ctx.quadraticCurveTo((sx(f, from[0]) + sx(f, to[0])) / 2, Math.min(sy(f, from[1]), sy(f, to[1])) - 18, sx(f, to[0]), sy(f, to[1]));
    ctx.stroke();
  }
  const r = Math.max(3.5, scale * 0.12);
  index.replay.residents.forEach((_, i) => {
    const [x, y] = positionAt(index, i, tick);
    ctx.fillStyle = STATE_COLORS[moment.states[i] ?? 0] ?? MUTED;
    ctx.strokeStyle = "rgba(16,16,18,0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx(f, x), sy(f, y), r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  ctx.fillStyle = moment.shelvesEmpty ? "#ec4647" : INK;
  ctx.font = "15px system-ui, sans-serif";
  ctx.fillText(moment.caption, 16, height - 16, width - 32);
}
