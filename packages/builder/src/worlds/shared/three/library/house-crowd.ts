// Draws a full house: tens of thousands on their seats. Those nearest the eye go to the library's own crowd as single
// figures with every body size it has; all others are rows of the four small bodies here, four draws for all of them.
// Everybody keeps one state, so nobody changes what they do when their body does.
import type { Camera, IUniform, Material, Object3D, WebGLRenderer } from "three";
import type { AxisView } from "../axis-camera.ts";
import { phoneTier } from "../quality.ts";
import type { ShadowCaster } from "../sun-shadow-pass.ts";
import { LibraryCrowd, sharedCorners } from "./crowd.ts";
import { FAR_CORNERS, FAR_GROWN } from "./far-body.ts";
import { parted, partsAt, sitsIn, sizeOf, type Shown } from "./figure.ts";
import { holding, type Figure, type Library, type PeopleDraws, type Choice } from "./frame.ts";
import { ACTS, framesOf, type House, type HouseFrame } from "./house-frame.ts";
import type { Clip, PeopleData } from "./pack.ts";
import { Rows } from "./rows.ts";
import { pictureReader, type PictureReader } from "./textures.ts";

/** The first act on one's feet, and the one that leads there and back. */
const UP = 4, RISE = 6, CLAP = 2;
/** Seconds to stand up or sit down, and to change from one motion to another. */
const RISE_LONG = 1.1, CHANGE = .35;
const TALL = 1.75;
/** Milliseconds to the next look while a body is still loading. */
const AGAIN = 60;
/** The most drawn as single figures, from how many pixels on; the most after them in the light body; from how many pixels the
 *  larger of the two small ones; and from how many the smaller. Below that a body of a dozen triangles gives the same few pixels. */
export const MOST_CLOSE = 420, CLOSE_PX = 16, MOST_NEXT = 1800, SMALL_PX = 8.5, FAR_PX = 3;
/** So many files and people right at the eye: everybody beside it sits still, shoulder to shoulder. Only for those
 *  in the picture, not for who sits beside the eye. A phone has their pictures at half size too. */
const CLOSE_BY = [11, 20, { full: 140 }] as const, CLOSE_BY_PHONE = [6, 12, { full: 48 }] as const;
const STEPS = 160;
/** The size of whoever is drawn as a single figure; the others have the number of their body. */
const SINGLE = 5;

class HouseCrowd implements PeopleDraws {
  private readonly crowd: LibraryCrowd; private readonly rows: readonly Rows[]; private readonly clips = new Map<object, readonly Clip[]>();
  private readonly data: PeopleData; private readonly canvas: object; private readonly told: (holds: boolean) => void;
  private raised = new Float32Array(0); private since = new Float64Array(0); private last = new Float64Array(0); private act = new Uint8Array(0); private was = new Uint8Array(0); private size = new Uint8Array(0);
  private picked = new Int32Array(0); private tall = new Float32Array(0); private readonly steps = new Int32Array(STEPS + 1);
  private ready = false; private house: House | undefined; private readonly figures = new Map<number, Figure>();
  private readonly now: Shown = { a: 0, b: 0, mix: 0, hand: undefined, back: undefined }; private readonly before: Shown = { a: 0, b: 0, mix: 0, hand: undefined, back: undefined };
  private readonly at: Figure = { id: "", x: 0, y: 0, z: 0, ahead: 1, across: 0, unit: 1, act: "sit", stride: 0, room: 0 };

  constructor(told: (holds: boolean) => void, data: PeopleData, city: Readonly<Record<string, IUniform>>, renderer: WebGLRenderer, camera: Camera, reader = pictureReader(renderer, phoneTier())) {
    this.told = told; this.data = data; this.canvas = renderer.domElement;
    // A crowd that claps and raises its arms changes motion far: along a screw nothing swells on the way (shader.ts). No street here has the light of a modern one.
    this.crowd = new LibraryCrowd(data, { ...city, screw: { value: 1 }, fewLamps: { value: 1 }, deepShade: { value: 1 } }, renderer, camera, reader, reader.small ? CLOSE_BY_PHONE : CLOSE_BY);
    const solid = this.crowd.sizes[2]!.mesh.material as Material, rows = (level: 1 | 2 | 3): Rows => { const most = Math.max(...data.persons.map((p) => p.levels[level][1])); return new Rows(most, solid, sharedCorners(data, level, most)); };
    this.rows = [rows(1), rows(2), rows(3), new Rows(FAR_CORNERS, solid)];
  }

  emit(walkers: readonly Figure[], view: AxisView, seconds: number, list: Object3D[], casters: ShadowCaster[] | null): boolean {
    // Before the card holds their pictures nobody is drawn, also not those close by: the old figures still stand there.
    const held = holding.get(this.canvas) === this.data, frame = held ? framesOf.get(walkers) : undefined, close = held ? [...walkers] : [];
    for (const rows of this.rows) rows.begin();
    if (frame) this.seats(frame, view, seconds, close);
    const more = this.crowd.emit(close, view, seconds, list, casters);
    this.ready = holding.get(this.canvas) === this.data;
    this.told(this.ready);
    if (this.ready) for (const rows of this.rows) if (rows.send()) list.push(rows.mesh);
    if (frame && this.crowd.waiting()) setTimeout(frame.again, AGAIN);
    return more || !!frame?.seen.length;
  }

  private seats({ house, seen, there, does }: HouseFrame, view: AxisView, seconds: number, close: Figure[]): void {
    if (this.house !== house) this.begin(house);
    const { at, ahead, unit, who, blocks, sink, most: [mostClose, mostNext] = [MOST_CLOSE, MOST_NEXT] } = house, { picked, tall, steps, rows, now, before } = this, clock = performance.now() / 1000;
    const p = view.perspective, { front, right, down, w, h } = view, eye = p?.eye, person = TALL * unit;
    // Who is in the picture and how tall.
    let n = 0;
    steps.fill(0);
    for (const b of seen) for (let i = blocks[b]!.first, end = i + blocks[b]!.count; i < end; i++) {
      if (!there[i]) continue;
      let px = person * view.scale;
      if (eye && p) {
        const dx = at[i * 3]! - eye[0]!, dy = at[i * 3 + 1]! + .7 * unit - eye[1]!, dz = at[i * 3 + 2]! - eye[2]!, away = -(dx * front[0] + dy * front[1] + dz * front[2]);
        if (away < -.8 * unit) continue;
        const k = p.focal / Math.max(away, .3 * unit), pad = unit * k;
        if (Math.abs(dx * right[0] + dy * right[1] + dz * right[2]) * k > w / 2 + pad || Math.abs(dx * down[0] + dy * down[1] + dz * down[2]) * k > h / 2 + 1.2 * pad) continue;
        px = person * k;
      }
      picked[n] = i; tall[n++] = px;
      if (px >= CLOSE_PX) steps[step(px)]!++;
    }
    // From the nearest on, as many as are drawn as single figures, then as many as have the light body.
    let line = STEPS, sum = steps[STEPS]!;
    while (line > 0 && sum + steps[line - 1]! <= mostClose) sum += steps[--line]!;
    let next = line; sum = 0;
    while (next > 0 && sum + steps[next - 1]! <= mostNext) sum += steps[--next]!;
    const { act, was, raised, since, last } = this;
    for (let k = 0; k < n; k++) {
      const i = picked[k]!, px = tall[k]!, c = who[i]!, want = does(i), dt = clock - last[i]!, up = want >= UP;
      last[i] = clock;
      if (dt > .6) { raised[i] = up ? 1 : 0; act[i] = was[i] = want; since[i] = -9; } else {
        const r = raised[i] = up ? Math.min(1, raised[i]! + dt / RISE_LONG) : Math.max(0, raised[i]! - dt / RISE_LONG), shows = r > 0 && r < 1 ? RISE : want;
        if (shows !== act[i]) { was[i] = act[i]!; act[i] = shows; since[i] = clock; }
      }
      // Whoever has a size keeps it a step longer, so nobody flickers between two.
      const big = px >= CLOSE_PX ? step(px) : -9, size = this.size[i]!, level = big >= line - (size === SINGLE ? 1 : 0) ? SINGLE : big >= next - (size === 1 ? 1 : 0) ? 1 : px >= SMALL_PX * (size === 2 ? .95 : 1) ? 2
        // By their own height, so that not all of a stand change in the same picture.
        : !c.person.far || px * c.size >= FAR_PX * (size === 3 ? .95 : 1) ? 3 : 4;
      this.size[i] = level;
      const sunk = sink ? sink[i]! * (1 - raised[i]!) : 0;
      if (level === SINGLE) {
        let f = this.figures.get(i);
        if (!f) this.figures.set(i, f = { id: "seat." + i, x: at[i * 3]!, y: 0, z: at[i * 3 + 2]!, ahead: ahead[i * 2]!, across: ahead[i * 2 + 1]!, unit, act: "sit", stride: 0, room: 0, wears: c });
        f.y = at[i * 3 + 1]! - sunk; f.low = sunk / unit; f.act = ACTS[act[i]!]!; f.stride = raised[i]! * unit * c.size;
        close.push(f);
        continue;
      }
      const left = 1 - (clock - since[i]!) / CHANGE, f = this.at, clips = this.clipsOf(c), parts = left > 0 ? partsAt(c.person, clips[was[i]!]!, clips[act[i]!]!) : 0;
      this.show(c, act[i]!, i, seconds, now);
      if (left > 0) this.show(c, was[i]!, i, seconds, before);
      const rest = left <= 0 ? 0 : parts ? parted(c.person.clips["part"]!, parts, act[i] === CLAP, 1 - left, now, before) : left * left * (3 - 2 * left);
      f.x = at[i * 3]!; f.y = at[i * 3 + 1]! - sunk; f.low = sunk / unit; f.z = at[i * 3 + 2]!; f.ahead = ahead[i * 2]!; f.across = ahead[i * 2 + 1]!; f.unit = unit;
      const [first, corners] = sizeOf(c.person, level, sitsIn(ACTS[act[i]!]!, raised[i]!));
      rows[level - 1]!.add(f, c, level === 4 ? c.size * FAR_GROWN : c.size, now, left > 0 ? before : now, rest, first, corners);
    }
    if (this.figures.size > 4 * MOST_CLOSE) this.figures.clear();
  }

  private clipsOf({ person }: Choice): readonly Clip[] {
    let clips = this.clips.get(person);
    if (!clips) this.clips.set(person, clips = ACTS.map((name) => person.clips[name] ?? person.clips["sit"]!));
    return clips;
  }

  /** The two frames somebody shows of an act: by the clock, or on the way up by how far they are. */
  private show(c: Choice, act: number, i: number, seconds: number, out: Shown): void {
    const [first, frames, long] = this.clipsOf(c)[act]!, at = act === RISE ? this.raised[i]! * (frames - 1) : (seconds + c.offset) / long, whole = Math.floor(at), one = ((whole % frames) + frames) % frames;
    out.a = first + one; out.b = first + (act === RISE ? Math.min(one + 1, frames - 1) : (one + 1) % frames); out.mix = at - whole;
  }

  private begin(house: House): void {
    const n = house.who.length;
    this.house = house; this.figures.clear();
    this.raised = new Float32Array(n); this.since = new Float64Array(n); this.last = new Float64Array(n).fill(-9); this.act = new Uint8Array(n); this.was = new Uint8Array(n); this.size = new Uint8Array(n);
    this.picked = new Int32Array(n); this.tall = new Float32Array(n);
  }
  bytes(): number { return this.crowd.bytes() + this.rows.reduce((sum, rows) => sum + rows.bytes(), 0); }
  dispose(): void { this.told(false); for (const rows of this.rows) rows.dispose(); this.crowd.dispose(); }
}
/** Heights on the canvas in even ratios, 0 to STEPS: from CLOSE_PX to sixty times that. */
const step = (px: number): number => Math.min(STEPS, Math.max(0, Math.floor(Math.log(px / CLOSE_PX) * (STEPS / 4.1))));

/** What draws the house on one canvas; `told` hears whether the card holds everybody. */
export const houseCrowd = (told: (holds: boolean) => void = () => {}, reader?: PictureReader): Library["Crowd"] =>
  class extends HouseCrowd { constructor(...[data, city, renderer, camera]: ConstructorParameters<Library["Crowd"]>) { super(told, data, city, renderer, camera, reader); } };
