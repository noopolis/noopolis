// The guests of the Amphitheatre of Pompeii in the dressed bodies of the Romans: who sits on which seat with which face,
// who is on the way, and who sells on the aisles. The old figures (pompeii-stands.ts) stand in until the bodies are in.
// Few wear the toga: the officials in the first rows and one in four of those who could; everybody else a tunic or mantle.
import { periodCrowdOutfit } from "@noopolis/model";
import { renderLook } from "../../../core/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { headsFor, looksFor, romanOf, romansIn, ROMAN_SEAT, seatRomans, tallEnough, TINTS, type Figure, type House, type RomanLook, type TrafficItem } from "../../../shared/three/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import { BOUT_ENDS, BOUT_MIN } from "../layout/arena-fights.ts";
import { facesOf } from "../layout/colosseum-dress.ts";
import { moodOf } from "../layout/colosseum-mood.ts";
import { AMPHITHEATRE_CROWD, onTheSand } from "../layout/pompeii-amphitheatre-life.ts";
import { AMPHITHEATRE_PLAN } from "../layout/pompeii-amphitheatre-plan.ts";
import { amphitheatreSeats, spectatorId, type AmphitheatreSeat } from "../layout/pompeii-amphitheatre-seats.ts";
import { seatBlocks, showHours, spectatorsAt, type SeatBlock, type Spectator } from "../layout/pompeii-amphitheatre-stands.ts";
import { hash01, type VenueShellOf } from "../layout/pompeii-venue-crowd.ts";
import { AMPHITHEATRE, POMPEII_VENUE_DATA, venueBuilding, venueState } from "../layout/pompeii-venue-schedule.ts";
import { onSandFigure, type Part } from "../three/arena-fighters.ts";
import { basketOf, type DrawnStands, type Hidden } from "../three/pompeii-stands.ts";
import { inView } from "./colosseum-romans.ts";

/** One in so many men above the first rows keeps the toga his place would allow. */
const TOGA = .25;
/** Fewer full figures than in the Colosseum: beside the painted stone of these stands the picture stays the same, and a frame is a fifth shorter. */
const MOST = [160, 700] as const;

/** The canvases with the guests in range. There they stay until they are this much smaller than when they came, so nobody at the line comes and goes. */
const inRange = new WeakSet<object>(), STAYS = .85;
/** Whether the nearest guest is tall enough in the picture to be seen: from high over the city the house is not drawn, and the card gets its place back. */
function nearEnough(camera: SceneCamera, [x, z, r]: VenueShellOf, canvas: object): boolean {
  const eye = camera.perspective?.eye, away = eye ? Math.hypot(Math.max(0, Math.hypot(eye[0]! - x, eye[2]! - z) - r), eye[1]!) : 0, near = tallEnough(camera, away, 1 / M / (inRange.has(canvas) ? STAYS : 1));
  inRange[near ? "add" : "delete"](canvas);
  return near;
}

interface Seated {
  readonly house: House; readonly blocks: readonly SeatBlock[]; readonly there: Uint8Array; readonly calm: Uint8Array;
  /** The number of a seat in the house. */
  readonly place: Int32Array;
}
const { shell } = AMPHITHEATRE_CROWD;
const houses = new WeakMap<MapBuilding, Seated>();

const partOf = (id: string): Part => id.includes(".horn.") ? "horn" : id.includes(".umpire.") ? "umpire" : id.split(".")[3]!.startsWith("1") ? "murmillo" : "thraex";
function lookOf(seat: AmphitheatreSeat): RomanLook {
  const id = spectatorId(seat), worn = periodCrowdOutfit(id), outfit = worn === "toga" && seat.tier !== "ima" && hash01(id, 21) > TOGA ? "tunica-citizen" : worn, looks = looksFor(id, outfit)!;
  return looks[Math.floor(hash01(id, 22) * looks.length)]!;
}

function seatedOf(map: CityMap, b: MapBuilding): Seated {
  let made = houses.get(b);
  if (made) return made;
  const seats = amphitheatreSeats(map, b), blocks = seatBlocks(map, b), order = blocks.flatMap(({ places }) => places), n = order.length;
  const at = new Float32Array(n * 3), ahead = new Float32Array(n * 2), sink = new Float32Array(n), place = new Int32Array(seats.length).fill(-1);
  const placed = order.map((i) => { const seat = seats[i]!; return { rank: seat.tier, row: seat.row, bay: seat.bay, at: seat.at, dress: lookOf(seat) }; });
  const faces = facesOf(placed, headsFor, TINTS, M, AMPHITHEATRE_PLAN.tiers.map(({ id }) => id), AMPHITHEATRE_PLAN.bays);
  const who = order.map((i, k) => {
    const seat = seats[i]!, [x, y, z] = seat.at, { base } = seat, { head, tint } = faces[k]!;
    place[i] = k; at.set([x, y - seat.step, z], k * 3); ahead.set([Math.cos(seat.heading), Math.sin(seat.heading)], k * 2); sink[k] = ROMAN_SEAT / M - seat.step;
    return romanOf(placed[k]!.dress, head, tint, [hash01(base, 11), hash01(base, 12), hash01(base, 14), hash01(base, 15)]);
  });
  let first = 0;
  const runs = blocks.map(({ places }) => { const run = { first, count: places.length }; first += places.length; return run; });
  houses.set(b, made = { house: { at, ahead, sink, most: MOST, unit: 1 / M, who, blocks: runs }, blocks, there: new Uint8Array(n), calm: Uint8Array.from(order, (i) => seats[i]!.row ? 0 : 1), place });
  return made;
}

/** Hands the house of this minute to the picture; undefined while the old figures have to be drawn. `again` draws once more. */
export function seatAmphitheatre(map: CityMap, minute: number, camera: SceneCamera, hides: (shell: VenueShellOf) => Hidden, again: () => void, canvas: object): DrawnStands | undefined {
  const b = renderLook() === "detailed" ? venueBuilding(map, AMPHITHEATRE) : undefined, hours = showHours();
  if (!b || !hours || minute < hours.open - 10 || minute > hours.end + 15 || !nearEnough(camera, shell(map, b), canvas) || !romansIn(again)) return undefined;
  const { house, blocks, there, calm, place } = seatedOf(map, b), hidden = hides(shell(map, b)), items: TrafficItem[] = [], walkers: Figure[] = [];
  const seen = blocks.flatMap((block, i) => inView(camera, block) && !block.corners.every(([x, y, z]) => hidden(x, y, z)) ? [i] : []);
  const walk = (person: Spectator): void => {
    const { index, at: [x, y, z], heading, stride, sells } = person, id = sells ? `amphitheatre.seller.${index}` : `amphitheatre.guest.${index}`, looks = looksFor(id, "tunica-poor")!;
    if (person.walled && hidden(x, y, z)) return;
    const wears = sells ? romanOf(looks[index % looks.length]!, index % headsFor(looks[index % looks.length]!).count, index % TINTS, [hash01(id, 11), .5, hash01(id, 14), hash01(id, 15)]) : house.who[place[index]!]!;
    walkers.push({ id, x, y, z, ahead: Math.cos(heading), across: Math.sin(heading), unit: 1 / M, act: stride === undefined ? "stand" : "walk", stride: Math.abs(stride ?? 0), room: 0, wears });
    if (sells) items.push(basketOf(person, PEOPLE_SCALE * wears.size));
  };
  there.fill(0);
  spectatorsAt(map, b, minute, (person) => {
    const k = person.sells ? -1 : place[person.index]!, sits = k >= 0 && (person.posture === "seated" || person.stride === undefined);
    if (sits) there[k] = 1; else walk(person);
  }, undefined, {
    sees: (part) => inView(camera, part),
    whole: (_block, _moment, people) => { people(({ index }) => { there[place[index]!] = 1; }); return true; },
  });
  const seconds = performance.now() / 1000, staged = new Set<string>(), bout = (minute - hours.games) % BOUT_MIN;
  onTheSand(map, b, minute, venueState(AMPHITHEATRE, { minute, warm: true }), POMPEII_VENUE_DATA, (person) => {
    const [x, y, z] = person.at, figure = onSandFigure(person, partOf(person.id), seconds, minute < hours.games || bout < .5 || bout > BOUT_ENDS && bout < BOUT_ENDS + .5);
    if (!figure) return;
    staged.add(person.id);
    if (!hidden(x, y, z)) walkers.push(figure);
  });
  const mood = moodOf(minute, seconds, undefined), games = minute >= hours.games && minute < hours.out;
  return seatRomans({ house, seen, there, does: (i) => mood(i, !games || calm[i] === 1), walkers, staged, again }, canvas) ? { poses: [], items } : undefined;
}
