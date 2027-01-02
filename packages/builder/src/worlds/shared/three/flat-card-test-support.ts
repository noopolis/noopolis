// For tests: the graphics card of one page with an open home. The room, its people and their bodies are the real ones; how
// each picture, program and first drawing ends is said by hand.
import { AsyncLocalStorage } from "node:async_hooks";
import { PerspectiveCamera, RawShaderMaterial, Scene, type Mesh, type Object3D, type WebGLRenderer } from "three";
import { fileOf } from "./library/child.ts";
import { holding } from "./library/frame.ts";
import { FlatPeople } from "./flat-people.ts";
import { cardOf, Pictures } from "./library/pictures-test-support.ts";
import type { HomeResident } from "./library/split.ts";
import type { SceneFrame } from "./scene-frame.ts";

/** `twice`: handed over a second time. */
export type End = "well" | "twice" | "refused" | "never" | "throws";
// Whose pictures are being opened, and whose body a mesh is: the file they wear. Who comes first differs from machine to machine.
const opening = new AsyncLocalStorage<string>(), wearers = new WeakMap<object, string>();
/** The file of the person whose body this is. */
export const wearerOf = (mesh: object): string | undefined => wearers.get(mesh);
/** Loads the body of one person, so that the card knows whose pictures and programs it is asked for. */
export async function bodyOf<T extends { rows: { mesh: object } }>(id: string, load: () => Promise<T | undefined>): Promise<T | undefined> {
  const file = fileOf(id), body = await opening.run(file, load);
  if (body) wearers.set(body.rows.mesh, file);
  return body;
}
const cards = new Map<unknown, HomeCard>();
export const homeCard = (canvas: unknown): HomeCard => cards.get(canvas)!;

/** Stands for KTX2Loader. One that is closed forgets what it was at, like the real one. */
export class HomeLoader {
  private card: HomeCard | undefined; private closed = false;
  setWorkerLimit(): this { return this; }
  detectSupport(renderer: WebGLRenderer): this { this.card = homeCard(renderer.domElement); this.card.decoders++; return this; }
  parse(_: unknown, done: (t: unknown) => void, failed: (e: unknown) => void): void {
    const card = this.card!; card.asked++;
    const end = card.picture(opening.getStore()), come = (): void => { if (!this.closed || card.says) card.pictures.open().then(done, failed); };
    if (end === "never") card.late.push(come); else if (end === "well") come(); else if (end === "twice") { come(); come(); } else failed(new Error("no picture"));
  }
  dispose(): void { this.closed = true; this.card!.decoders--; }
}

const isBody = (o: Object3D | undefined): boolean => !!(o as Mesh | undefined)?.geometry?.getAttribute("strand");

export class HomeCard {
  readonly pictures = new Pictures();
  /** How each ends, by the file of the person it is for. */
  picture: (file?: string) => End = () => "well";
  program: (file?: string) => End = () => "well";
  drawing: (file?: string) => End = () => "well";
  /** A closed decoder hands over all the same what it was at. */
  says = false;
  asked = 0; programs = 0; decoders = 0; near = 0; plain = 0;
  /** The same for the mattresses, the programs of the room itself; and of each asked for, how often its shape was given back. */
  readonly beds: { program: (n: number) => End; drawing: (n: number) => End; programs: number; drawings: number; given: Map<Object3D, number> } =
    { program: () => "well", drawing: () => "well", programs: 0, drawings: 0, given: new Map() };
  /** What hangs, each to be ended by hand. */
  readonly late: (() => void)[] = [];
  private readonly renderer: WebGLRenderer; private readonly base = new RawShaderMaterial(); private readonly eye = new PerspectiveCamera();
  private readonly canvas: object;

  constructor(canvas: object) {
    this.canvas = canvas;
    cards.set(canvas, this);
    this.renderer = Object.assign(cardOf(canvas), { getScissor: (v: unknown) => v, getScissorTest: () => false, setScissor: () => {}, setScissorTest: () => {},
      render: ({ children: [what] }: Scene) => { if ((isBody(what) ? this.drawing(wearerOf(what!)) : this.beds.drawing(this.beds.drawings++)) !== "well") throw new Error("no drawing"); },
      compileAsync: ({ children: [what] }: Scene) => this.compile(isBody(what) ? this.body(what!) : this.bed(what as Mesh)) });
  }

  private body(mesh: Object3D): End { this.programs++; return this.program(wearerOf(mesh)); }
  private bed(mesh: Mesh): End {
    const { given } = this.beds;
    if (!given.has(mesh)) { given.set(mesh, 0); mesh.geometry.addEventListener("dispose", () => { given.set(mesh, given.get(mesh)! + 1); }); }
    return this.beds.program(this.beds.programs++);
  }

  private compile(end: End): Promise<void> {
    if (end === "throws") throw new Error("no compiler");
    if (end === "refused") return Promise.reject(new Error("no program"));
    return end === "well" ? Promise.resolve() : new Promise((done) => { this.late.push(done); });
  }

  /** What the renderer of the city does with the open room. The crowd outside is said to be in. */
  paint(frame: SceneFrame): void {
    if (frame.people) holding.set(this.canvas, frame.people.library.data);
    const list: Object3D[] = [];
    frame.flat?.emit(list, this.base, this.renderer);
    frame.flat?.prime?.(this.renderer, this.eye);
    this.near = list.filter(isBody).length;
    this.plain = frame.traffic.reduce((n, { bodies }) => n + bodies.length, 0);
  }
  /** People who all wear one file, in a room of their own on this card. Returns how to take them through a frame, and out. */
  namesakes(ids: readonly string[], file: string): { frame(): number; dispose(): void } {
    const people = new FlatPeople(), scene = new Scene();
    const roster = new Map<string, HomeResident>(ids.map((id) => [id, { id, child: false, hair: [0, 0, 0], choice: { person: { id: file, sex: "f" } as HomeResident["choice"]["person"], size: 1, inks: [0, 0, 0, 0], carry: "none", offset: 0 } }]));
    return { frame: () => {
      people.sync(roster, undefined, this.base, this.renderer); people.warmStep(this.renderer, this.eye, scene);
      return people.readyFor({ beds: [], fixtures: [], near: true, residents: true }) ? ids.length : 0;
    }, dispose: () => { people.dispose(); } };
  }
  dispose(): void { this.base.dispose(); }
}
