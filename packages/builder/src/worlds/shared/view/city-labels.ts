import type { Person, Society } from "@noopolis/model";
import { drawIcons } from "@noopolis/ui";
import type { LiveAgentVitals } from "../../core/index.ts";
import type { Bounds4, Point, SceneCamera } from "../layout/index.ts";
import { iconNode } from "./icon-node.ts";
import { measureLabels, placeLabel, type Occupied } from "./scene-labels.ts";

export const citySymbols: Readonly<Record<string, string>> = { house: "home", school: "book", office: "org", park: "park" };

// What the labels read of the view state.
export interface CityLabelUi {
  selected?: string | null | undefined;
  buildingRoom?: string | null | undefined;
  cityPlan?: boolean | undefined;
  showVitals?: boolean | undefined;
  showSentiments?: boolean | undefined;
  zoom: number;
}
// A name set into the mesh: the button follows it when the signs are used.
interface Sign { at: Point }
// A building or place the labels name.
export interface LabelPlace {
  id: string; name: string; kind: string; anchor: Point; parkSign?: Sign | undefined; roofSign?: Sign | undefined;
  // No name in the mesh (a place inside a landmark): the label stands in for one at every zoom.
  unlettered?: boolean | undefined;
}
export interface LabelDistrict { id: string; name: string; bounds: Bounds4 }
export interface LabelCity {
  places: ReadonlyMap<string, LabelPlace>;
  districts: ReadonlyMap<string, LabelDistrict>;
  footprints?: ReadonlyMap<string, unknown> | undefined;
  // Named buildings that are not places, shown below every place name.
  landmarks?: readonly { name: string; at: Point }[] | undefined;
  // Optional terrain surface height at (x, z) so labels occluded behind hills/cliffs hide automatically.
  terrainHeight?: ((x: number, z: number) => number) | undefined;
}
// The opened building: its seats and beds, and the room names of its floor.
export interface LabelInside {
  id: string;
  index: number;
  seats: { p: Person; at: Point; station?: string | undefined }[];
  beds?: { id: string; at: Point }[] | undefined;
  labels: { id?: string | undefined; at: Point; shortLabel?: string | undefined; name: string; key: string }[];
}
// A live agent's pose, as far as the labels read it.
export interface LabelPose {
  posture?: string | undefined;
  inside?: { id: string; floor: number } | undefined;
  at?: Point | undefined;
  scale?: number | undefined;
  offstage?: boolean | undefined;
}
export type AgentPoseOf = (id: string) => LabelPose | null | undefined;
export type AgentVitalsOf = () => Readonly<Record<string, LiveAgentVitals>> | undefined;
export type PositionLabels = (camera: SceneCamera, w: number, h: number, inside: LabelInside | null | undefined,
  away?: ReadonlySet<string> | null, reserved?: readonly Occupied[] | null) => Occupied[];

interface Label {
  id: string | undefined;
  at: Point;
  style: string;
  title: string;
  fill: (el: HTMLElement) => void;
  type: string;
  priority: number;
  station?: string | null | undefined;
  roomKey?: string | undefined;
  el: HTMLElement;
  bedOnly?: boolean | undefined;
  place?: LabelPlace;
  sign?: Sign | undefined;
}

function text(tag: "b" | "span", value: string): HTMLElement {
  const el = document.createElement(tag);
  el.textContent = value;
  return el;
}

export function cityLabels(layer: HTMLElement, s: Society, u: CityLabelUi, city: LabelCity, whole: boolean,
  sectionPlaces: readonly LabelPlace[], agentPose?: AgentPoseOf): PositionLabels {
  const people = new Map(s.people.map(p => [p.id, p]));
  const places = [...city.places.values()],
    symbols = citySymbols;
  let labels: Label[] = [],
    mode = "";
  function setLabels(nextMode: string, inside: LabelInside | null | undefined): void {
    mode = nextMode;
    labels = [];
    const add = (id: string | undefined, at: Point, style: string, title: string, fill: (el: HTMLElement) => void, type: string,
      priority = 0, station?: string | null, roomKey?: string): Label => {
      const label: Label = { id, at, style, title, fill, type, priority, station, roomKey, el: document.createElement(id ? "button" : "span") };
      labels.push(label);
      return label;
    };
    if (inside) {
      const seated = new Set(inside.seats.map(seat => seat.p.id));
      const upperBeds = (inside.beds || []).filter(bed => !seated.has(bed.id)).flatMap(bed => {
        const p = people.get(bed.id);
        return p ? [{ p, at: bed.at, station: undefined, bedOnly: true }] : [];
      });
      for (const seat of [...inside.seats.map(entry => ({ ...entry, bedOnly: undefined })), ...upperBeds]) {
        const label = add(
          seat.p.id,
          seat.at,
          "city-resident" + (seat.p.id === u.selected ? " chosen" : ""),
          "Inspect " + seat.p.name,
          el => el.append(text("b", seat.p.name)),
          "person",
          seat.p.id === u.selected ? 5 : 3,
          seat.station,
        );
        label.bedOnly = seat.bedOnly;
      }
      for (const r of inside.labels)
        add(r.id, r.at, r.shortLabel ? "city-room short-delegation" : "city-room", "Open " + r.name,
          el => { el.textContent = r.shortLabel || r.name; }, "room", r.id && !u.buildingRoom ? 4 : 1, null, r.key);
    }
    {
      if (!inside && whole && city.districts.size > 1)
        for (const d of city.districts.values()) {
          if (d.id === s.id || city.footprints?.has(d.id)) continue;
          const [l, r, b, t] = d.bounds;
          add(
            d.id,
            [(l + r) / 2, 3.3, (b + t) / 2],
            "city-district",
            "Explore " + d.name,
            el => el.append(document.createElement("i"), d.name),
            "district",
            mode === "districts" ? 5 : 1,
          );
        }
      const sites = whole ? places : sectionPlaces;
      for (const p of sites) {
        if (p.id === inside?.id) continue;
        const sign = p.parkSign || p.roofSign;
        const style = "city-building " + p.kind + (sign ? " city-world-label" : ""),
          priority = inside ? 0 : p.kind === "house" ? 2 : 3;
        const label = add(
          p.id,
          p.anchor,
          style,
          "Open " + p.name,
          el => el.append(iconNode(String(symbols[p.kind])), text("span", p.name)),
          p.kind,
          priority,
        );
        label.place = p;
        label.sign = sign;
      }
      if (!inside && whole) for (const landmark of city.landmarks ?? [])
        add(undefined, landmark.at, "city-landmark", landmark.name, el => el.append(text("span", landmark.name)), "landmark", 0);
    }
    for (const n of labels) {
      const el = n.el;
      if (n.id) {
        el.className = n.style;
        el.setAttribute("type", "button");
        el.dataset["orbitId"] = n.id;
        el.dataset["placeKind"] = n.type;
        el.setAttribute("aria-label", n.title);
        if (n.roomKey) el.dataset["roomKey"] = n.roomKey;
        if (n.station) {
          el.setAttribute("aria-description", n.station);
          el.title = n.station;
        } else if (n.place) el.title = n.place.name;
      } else el.className = n.style;
      n.fill(el);
    }
    layer.replaceChildren(...labels.map(n => n.el));
    drawIcons(layer);
  }
  function positionLabels(camera: SceneCamera, w: number, h: number, inside: LabelInside | null | undefined,
    away?: ReadonlySet<string> | null, reserved?: readonly Occupied[] | null): Occupied[] {
    const useSigns = !u.cityPlan;
    layer.classList.toggle("physical-place-names", useSigns);
    const nextMode = inside
      ? "inside:" + inside.id + "/" + inside.index + "/" + u.selected + "/" + (u.buildingRoom || "")
      : whole && city.districts.size > 1 && u.zoom < 1.32
        ? "districts"
        : "places";
    if (mode !== nextMode) setLabels(nextMode, inside);
    const accepted: Occupied[] = [...(reserved || [])], focusOnly: Occupied[] = [];
    const at = labels.map(n => {
      const pose = n.type === "person" ? agentPose?.(n.id ?? "") : undefined;
      const onFloor = pose && inside && pose.inside?.id === inside.id && pose.inside.floor === inside.index && pose.at
        ? pose.at : undefined;
      const relocated = onFloor && (pose?.posture === "sleeping" || (n.id !== undefined && away?.has(n.id)))
        ? onFloor : undefined;
      const [px = 0, py = 0, pz = 0] = relocated ?? [];
      const lift = pose?.posture === "sleeping" ? .55 : 1.25;
      const anchor: Point = relocated ? [px, py + lift * (pose?.scale ?? 1), pz] : useSigns && n.sign ? n.sign.at : n.at;
      let occluded = false;
      if (!inside && city.terrainHeight && n.type !== "district") {
        const [ax = 0, ay = 0, az = 0] = anchor;
        const [fx, fy, fz] = camera.front;
        for (const d of [6, 12, 20, 30, 42, 56, 74, 96]) {
          if (city.terrainHeight(ax + fx * d, az + fz * d) > ay + fy * d + 1.4) { occluded = true; break; }
        }
      }
      return { ...n, relocated: !!relocated, occluded, ...camera.project(anchor) };
    });
    const distance = (n: { x: number; y: number }): number => Math.hypot(n.x - w / 2, n.y - h / 2);
    at.sort((a, b) => b.priority - a.priority || distance(a) - distance(b));
    const shown = at.filter((n) => {
      const sign = useSigns && n.sign;
      // A landmark name waits until the city is close enough to read it among the places.
      const reveal = n.type === "landmark" ? mode !== "districts" && u.zoom >= 2.4
        : sign || n.place?.unlettered || mode !== "districts" || n.type === "district" || (n.type === "office" && w > 640 && places.length <= 90);
      // Avoid duplicating resident name pills when overhead vitals badges are shown for that floor.
      const suppressedByVitals = Boolean(u.showVitals && n.type === "person" && inside);
      // A live agent away from this seat is drawn where it is now.
      const absent = suppressedByVitals || (n.type === "person" && !n.relocated && (n.bedOnly || (n.id !== undefined && away?.has(n.id))));
      const show = !absent && !n.occluded && reveal && n.x >= 2 && n.y >= 2 && n.x <= w - 2 && n.y <= h - 2;
      if (!show && !n.el.hidden) n.el.hidden = true;
      return show;
    });
    measureLabels(shown.map((n) => n.el), camera);
    for (const n of shown) {
      // Pointer selection belongs to the lettering in the mesh. Its keyboard
      // button appears on focus and leaves nearby district labels free.
      focusOnly.length = 0;
      // A place with no name in the mesh steps around the district titles, and shows even when crowded.
      const unlettered = !!n.place?.unlettered;
      const options = { person: n.type === "person", room: n.type === "room", anchor: n.type === "room" ? 0 : 0.82, landing: unlettered };
      placeLabel(n.el, n, camera, useSigns && n.sign ? focusOnly : accepted, options);
      if (unlettered && n.el.hidden) placeLabel(n.el, n, camera, focusOnly, options);
    }
    return accepted;
  }
  return positionLabels;
}

// Toggleable, distance-culled 3D overhead agent vitals mini-bars (Energy, Hunger, Social, Mood + optional cr).
// Reports honest live body state only, never contradictory destination-override desires.
type VitalKey = "energy" | "hunger" | "social" | "mood";
type VitalTone = "positive" | "warning" | "negative" | "info";
const VITAL_SPECS: readonly (readonly [VitalKey, string])[] = [
  ["energy", "E"],
  ["hunger", "H"],
  ["social", "S"],
  ["mood", "M"],
];

function vitalTone(key: VitalKey, value: number): VitalTone {
  if (key === "hunger") return value >= 72 ? "negative" : value >= 48 ? "warning" : "positive";
  if (key === "social") return value <= 25 ? "negative" : value <= 45 ? "warning" : "info";
  return value <= 30 ? "negative" : value <= 55 ? "warning" : "positive";
}

interface VitalBadgeNode {
  el: HTMLButtonElement;
  cr: HTMLSpanElement;
  bars: Record<VitalKey, { cell: HTMLSpanElement; fill: HTMLSpanElement; lastVal: number; lastTone: string }>;
  lastTitle: string;
  lastCr: string;
}

interface Candidate {
  person: Person; vitals: LiveAgentVitals; x: number; y: number; priority: number;
  centerDist: number; focused: boolean; detailed: boolean; showCr: boolean; opacity: number;
}
function createVitalBadge(person: Person): VitalBadgeNode {
  const el = document.createElement("button");
  el.type = "button"; el.className = "city-vital-badge"; el.hidden = true;
  el.dataset["orbitId"] = person.id; el.dataset["vitalAgent"] = person.id;
  const head = document.createElement("span"), name = document.createElement("span"), cr = document.createElement("span");
  head.className = "city-vital-head"; name.className = "city-vital-name"; name.textContent = person.name;
  cr.className = "city-vital-cr"; cr.hidden = true;
  head.append(name, cr);
  const strip = document.createElement("span");
  strip.className = "city-vital-bars";
  const bars = {} as VitalBadgeNode["bars"];
  for (const [key, short] of VITAL_SPECS) {
    const cell = document.createElement("span"), label = document.createElement("span");
    const track = document.createElement("span"), fill = document.createElement("span");
    cell.className = "city-vital-bar"; cell.dataset["vitalKey"] = key;
    label.className = "city-vital-key"; label.textContent = short;
    track.className = "city-vital-track"; fill.className = "city-vital-fill";
    track.append(fill); cell.append(label, track); strip.append(cell);
    bars[key] = { cell, fill, lastVal: -1, lastTone: "" };
  }
  el.append(head, strip);
  return { el, cr, bars, lastTitle: "", lastCr: "" };
}

export function cityVitalsOverlay(
  layer: HTMLElement, society: Society, ui: CityLabelUi,
  agentPose?: AgentPoseOf, vitalsOf?: AgentVitalsOf, hoveredId?: () => string | null | undefined,
): (camera: SceneCamera, inside: LabelInside | null | undefined, reserved?: readonly Occupied[] | null) => Occupied[] {
  const pool = new Map<string, VitalBadgeNode>();
  const pane = layer.closest<HTMLElement>(".orbit-pane");
  const smallSociety = society.people.length <= 12;

  return (camera, inside, reserved) => {
    const vitalsMap = ui.showVitals ? vitalsOf?.() : undefined;
    if (!vitalsMap) { if (!layer.hidden) layer.hidden = true; return [...(reserved || [])]; }
    if (layer.hidden) layer.hidden = false;

    const w = camera.w, h = camera.h, camScale = camera.scale;
    const followingId = pane?.dataset["following"] ?? null, hover = hoveredId?.() ?? null;
    const candidates: Candidate[] = [];
    for (const person of society.people) {
      const vitals = vitalsMap[person.id];
      if (!vitals) continue;
      const pose = agentPose?.(person.id);
      if (!pose?.at || pose.offstage) continue;
      const focused = person.id === ui.selected || person.id === followingId;
      const hovered = person.id === hover;
      const inOpenFloor = Boolean(inside && pose.inside && pose.inside.id === inside.id && pose.inside.floor === inside.index);
      const outdoors = !pose.inside;
      const smallIndoor = Boolean(pose.inside && !inOpenFloor && smallSociety);
      if (!focused && !hovered && !inOpenFloor && !outdoors && !smallIndoor) continue;
      if (!focused && !hovered && camScale < 3.2) continue;

      const [px = 0, py = 0, pz = 0] = pose.at;
      const pScale = pose.scale ?? 1;
      const lift = smallIndoor ? 2.8 : pose.posture === "sleeping" ? 0.72 : 1.55;
      const pt = camera.project([px, py + lift * pScale, pz]);
      if (pt.x < 20 || pt.y < 24 || pt.x > w - 20 || pt.y > h - 12) continue;

      const detailed = focused || hovered || inOpenFloor || camScale >= 13.5;
      const showCr = vitals.budget !== undefined && (focused || hovered || inOpenFloor || camScale >= 15);
      const opacity = focused || hovered || camScale >= 12
        ? 1
        : Math.max(0.58, Math.min(1, 0.58 + ((camScale - 3.2) / 8.8) * 0.42));
      const priority = focused ? 100 : hovered ? 90 : inOpenFloor ? 60 : outdoors ? 40 : 20;
      candidates.push({
        person, vitals, x: pt.x, y: pt.y, priority,
        centerDist: Math.hypot(pt.x - w / 2, pt.y - h / 2),
        focused: focused || hovered, detailed, showCr, opacity,
      });
    }

    candidates.sort((a, b) => b.priority - a.priority || a.centerDist - b.centerDist);
    const maxCount = camScale >= 18 ? 16 : camScale >= 10 ? 12 : 8;
    const taken: Occupied[] = [...(reserved || [])];
    const shown = new Set<string>();
    let count = 0;

    for (const c of candidates) {
      if (!c.focused && count >= maxCount) continue;
      const bw = c.showCr ? 104 : c.detailed ? 84 : 68;
      const bh = c.detailed ? 38 : 26;
      const padX = c.detailed ? 8 : 14;
      const padY = c.detailed ? 6 : 12;
      const fits = (tx: number, ty: number): boolean =>
        !taken.some(b => tx < b.x + b.w + padX && tx + bw > b.x - padX && ty < b.y + b.h + padY && ty + bh > b.y - padY);
      const offsets: readonly [number, number][] = c.focused || smallSociety || c.priority >= 60
        ? [[0, 0], [0, -(bh + padY + 2)], [bw + padX + 2, 0], [-(bw + padX + 2), 0], [0, bh + padY + 2]]
        : [[0, 0]];
      let x = 0, y = 0, placed = false;
      for (const [dx, dy] of offsets) {
        const tx = Math.max(4, Math.min(w - bw - 4, Math.round(c.x - bw / 2 + dx)));
        const ty = Math.max(4, Math.min(h - bh - 4, Math.round(c.y - bh - 4 + dy)));
        if (c.focused || fits(tx, ty)) { x = tx; y = ty; placed = true; break; }
      }
      if (!placed) continue;
      taken.push({ x, y, w: bw, h: bh });
      shown.add(c.person.id);
      count++;

      let node = pool.get(c.person.id);
      if (!node) {
        node = createVitalBadge(c.person);
        pool.set(c.person.id, node);
        layer.append(node.el);
      }
      const { el, cr, bars } = node;
      el.classList.toggle("is-compact", !c.detailed);
      el.classList.toggle("is-focused", c.focused);
      const eVal = Math.round(c.vitals.energy), hVal = Math.round(c.vitals.hunger);
      const sVal = Math.round(c.vitals.social), mVal = Math.round(c.vitals.mood);
      const vals: Record<VitalKey, number> = { energy: eVal, hunger: hVal, social: sVal, mood: mVal };
      for (const [key] of VITAL_SPECS) {
        const b = bars[key], val = vals[key], tone = vitalTone(key, val);
        if (b.lastVal !== val) { b.lastVal = val; b.fill.style.width = `${val}%`; }
        if (b.lastTone !== tone) { b.lastTone = tone; b.cell.dataset["toneLevel"] = tone; }
      }
      const crText = c.showCr && c.vitals.budget !== undefined ? `${Math.round(c.vitals.budget)} cr` : "";
      if (node.lastCr !== crText) { node.lastCr = crText; cr.textContent = crText; cr.hidden = !crText; }
      const title = c.vitals.budget !== undefined
        ? `${c.person.name} · Energy ${eVal}% · Hunger ${hVal}% · Social ${sVal}% · Mood ${mVal}% · ${Math.round(c.vitals.budget)} cr`
        : `${c.person.name} · Energy ${eVal}% · Hunger ${hVal}% · Social ${sVal}% · Mood ${mVal}%`;
      if (node.lastTitle !== title) { node.lastTitle = title; el.title = title; el.setAttribute("aria-label", title); }
      el.style.transform = `translate3d(${x}px,${y}px,0)`;
      el.style.opacity = c.opacity < 0.99 ? c.opacity.toFixed(2) : "";
      if (el.hidden) el.hidden = false;
    }

    for (const [id, node] of pool) {
      if (!shown.has(id) && !node.el.hidden) node.el.hidden = true;
    }
    return taken;
  };
}
