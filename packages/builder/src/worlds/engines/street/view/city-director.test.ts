// The real-map tour as the viewer meets it: a chapter told on the story card only over a landed shot of its subject, a
// subject the camera cannot see skipped, the clock slowed while it plays, the storyteller asked ahead and its late reply
// swapped in, six chapters and an end, a shot asked for each chapter, a viewer free to move the camera meanwhile, and
// only Escape or Stop ending it, never a drag or a stray click;
// no card over a story that opens on its subject and nothing over the world builder. Run on the real Amsterdam frame of
// city-moments.fixture.json, over a stub page.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, test, vi } from "vitest";
import { cityDirector, TOUR_CHAPTERS } from "./city-director.ts";
import { inShot } from "./city-director-view.ts";
import { amsterdamMoments } from "./city-moments-test-support.ts";
import type { MomentSubject } from "./city-moments.ts";
import type { StoryAsk, StoryTeller } from "./city-story-voice.ts";
import type { StreetUi } from "./street-view-types.ts";
import type { ShotMode } from "../layout/street-shot.ts";

type Listener = (event: StubEvent) => void;
interface StubEvent { type?: string; target?: StubElement; clientX?: number; clientY?: number; key?: string; detail?: unknown;
  defaultPrevented?: boolean; preventDefault?(): void; stopPropagation?(): void }

class StubElement {
  tagName: string;
  className = "";
  type = "";
  hidden = false;
  textContent = "";
  dataset: Record<string, string> = {};
  children: StubElement[] = [];
  parent: StubElement | null = null;
  listeners = new Map<string, Listener[]>();
  constructor(tag: string, className = "") { this.tagName = tag.toUpperCase(); this.className = className; }
  append(...nodes: StubElement[]): void { for (const node of nodes) { node.parent = this; this.children.push(node); } }
  replaceWith(node: StubElement): void { if (this.parent) { node.parent = this.parent; this.parent.children = this.parent.children.map(c => c === this ? node : c); } this.parent = null; }
  remove(): void { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); this.parent = null; }
  setAttribute(): void {}
  addEventListener(type: string, fn: Listener): void { this.listeners.set(type, [...this.listeners.get(type) ?? [], fn]); }
  click(): void { for (const fn of this.listeners.get("click") ?? []) fn({ type: "click", target: this }); }
  matches(selector: string): boolean {
    return selector.split(",").map(s => s.trim()).some(s => s === this.tagName.toLowerCase() || (s.startsWith(".") && this.className.split(" ").includes(s.slice(1))));
  }
  querySelector(selector: string): StubElement | null { return this.querySelectorAll(selector)[0] ?? null; }
  querySelectorAll(selector: string): StubElement[] {
    return this.children.flatMap(child => [...child.matches(selector) ? [child] : [], ...child.querySelectorAll(selector)]);
  }
  contains(node: StubElement): boolean { for (let n: StubElement | null = node; n; n = n.parent) if (n === this) return true; return false; }
  closest(selector: string): StubElement | null { return this.matches(selector) ? this : this.parent?.closest(selector) ?? null; }
}

const fixture: unknown = JSON.parse(readFileSync(new URL("./city-moments.fixture.json", import.meta.url), "utf8"));
const { project, transit } = await amsterdamMoments();
const saved = { window: globalThis.window, document: globalThis.document, CustomEvent: globalThis.CustomEvent, Element: globalThis.Element, Node: globalThis.Node };
let windowListeners: Map<string, Listener[]>, sent: StubEvent[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
  windowListeners = new Map();
  sent = [];
  const stubWindow = {
    addEventListener(type: string, fn: Listener) { windowListeners.set(type, [...windowListeners.get(type) ?? [], fn]); },
    dispatchEvent(event: StubEvent) { sent.push(event); return true; },
    setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
    clearInterval: (id: number) => clearInterval(id),
  };
  Object.assign(globalThis, {
    window: stubWindow, Element: StubElement, Node: StubElement,
    document: { createElementNS: (_ns: string, tag: string) => new StubElement(tag), createElement: (tag: string) => new StubElement(tag), querySelector: () => null },
    CustomEvent: class { type: string; detail: unknown; constructor(type: string, init?: { detail?: unknown }) { this.type = type; this.detail = init?.detail; } },
  });
});
afterEach(() => { vi.useRealTimers(); Object.assign(globalThis, saved); });

interface Setup { visible?: (subject: MomentSubject) => boolean; ui?: StreetUi; offer?: boolean; focused?: boolean; tell?: StoryTeller;
  shot?: (mode: ShotMode) => void; people?: string[]; first?: unknown }
function setup({ visible = () => true, ui = { cityTourPlaying: true } as StreetUi, offer = false, focused = false, tell, shot, people, first = fixture }: Setup = {}) {
  const pane = new StubElement("div", "orbit-pane"), space = new StubElement("div", "orbit-space"), canvas = new StubElement("canvas", "world-canvas");
  space.append(canvas);
  pane.append(space);
  const stops: number[] = [], aims: string[] = [], controller = new AbortController();
  const cast = people ? { ...project, people: project.people.filter(p => people.includes(p.id)) } : project;
  const society = focused ? { ...cast, worldFocus: { place: project.teams[0]?.id ?? "", lock: false } } : cast;
  const director = cityDirector({ pane: pane as unknown as HTMLElement, ui, project: society, transit, offer, signal: controller.signal,
    follow: { follow: entry => aims.push(entry.id), stop: () => stops.push(aims.length) }, look: subject => aims.push(subject.id), visible,
    flying: () => false, drawn: () => true, tell, ...(shot && { shot }) });
  director.frame(first);
  const story = pane.querySelector(".city-story"), end = pane.querySelector(".city-story-stop"), card = pane.querySelector(".city-story-card");
  assert.ok(story && card);
  const blocks = (): StubElement[] => pane.querySelectorAll(".city-story-block");
  const text = (block: StubElement | undefined): string => block?.querySelector(".city-story-line")?.textContent ?? "";
  const fire = (type: string, event: StubEvent): StubEvent => {
    const full: StubEvent = { type, defaultPrevented: false, preventDefault() { full.defaultPrevented = true; }, stopPropagation() {}, ...event };
    for (const fn of windowListeners.get(type) ?? []) fn(full);
    return full;
  };
  return { director, pane, canvas, story, blocks, text, card, end, aims, stops, fire, dispose: () => controller.abort() };
}
const paces = (): unknown[] => sent.filter(e => e.type === "noopolis:tour-pace").map(e => (e.detail as { speed: number | null }).speed);

test("the tour slows the clock while it plays and tells a chapter only once the camera has landed on it", () => {
  const { director, blocks, text, pane, aims, dispose } = setup();
  assert.equal(director.active, true);
  assert.deepEqual(paces(), [10], "the clock slows so a tram's stop lasts long enough to watch");
  assert.ok(aims.length > 0, "the camera heads for the first moment's subject");
  assert.equal(blocks().length, 0, "nothing is told while the camera is on its way");
  assert.equal(pane.dataset["tourFraming"], "flying");
  vi.advanceTimersByTime(1000);
  assert.equal(pane.dataset["tourFraming"], "framed");
  assert.equal(blocks().length, 1);
  assert.match(text(blocks()[0]), /^Welcome to Amsterdam\. It is \d+:\d\d on a /, "the first chapter opens the tour with its time of day");
  assert.equal(pane.querySelector(".city-story-step")?.textContent, "Chapter 1 of " + TOUR_CHAPTERS);
  dispose();
  assert.deepEqual(paces(), [10, null], "leaving the world gives the viewer's speed back");
});

test("a stray click on the world neither ends the tour nor reaches what it hit", () => {
  const { director, canvas, fire, dispose } = setup();
  fire("pointerdown", { target: canvas, clientX: 400, clientY: 300 });
  fire("pointermove", { target: canvas, clientX: 403, clientY: 301 });
  fire("pointerup", { target: canvas, clientX: 403, clientY: 301 });
  const click = fire("click", { target: canvas, clientX: 403, clientY: 301 });
  assert.equal(director.active, true);
  assert.equal(click.defaultPrevented, true, "the click does not open a building or pick a walker");
  fire("keydown", { target: canvas, key: " " });
  assert.equal(director.active, true, "a key other than Escape leaves it playing");
  dispose();
});

test("a drag, the wheel or an arrow moves the camera while the tour plays on; Escape or the Stop button ends it", () => {
  const moved = setup({ visible: () => false });
  moved.fire("pointerdown", { target: moved.canvas, clientX: 400, clientY: 300 });
  moved.fire("pointermove", { target: moved.canvas, clientX: 420, clientY: 300 });
  moved.fire("wheel", { target: moved.canvas });
  moved.fire("keydown", { target: moved.canvas, key: "ArrowLeft" });
  assert.equal(moved.director.active, true);
  assert.equal(moved.pane.dataset["tour"], "playing");
  assert.deepEqual(paces(), [10], "the clock stays slowed for the tour");
  vi.advanceTimersByTime(1000);
  assert.equal(moved.pane.dataset["tourFraming"], "framed", "the viewer's own shot tells the moment, whatever it shows");
  assert.equal(moved.blocks().length, 1);
  moved.dispose();
  const key = setup();
  key.fire("keydown", { target: key.canvas, key: "Escape" });
  assert.equal(key.director.active, false);
  assert.equal(key.pane.dataset["tour"], "stopped");
  key.dispose();
  const button = setup();
  assert.ok(button.end, "the card offers a Stop button");
  button.end.click();
  assert.equal(button.director.active, false);
  assert.equal(button.story.hidden, true, "stopped, the card folds away");
  assert.equal(button.pane.querySelector(".city-story-resume")?.hidden, false, "to a Resume button");
  button.dispose();
});

test("each chapter asks the camera for its shot as it heads for the subject", () => {
  const shots: ShotMode[] = [], { pane, dispose } = setup({ shot: mode => shots.push(mode) });
  assert.equal(shots.length, 1);
  const kind = pane.dataset["tourChapter"];
  assert.ok(kind);
  assert.ok(["shoulder", "street", "closeup", "platform"].includes(shots[0] ?? ""), `${kind} asks for a known shot`);
  dispose();
});

test("a subject the landed camera cannot see is skipped without a word", () => {
  const { pane, blocks, dispose } = setup({ visible: () => false });
  vi.advanceTimersByTime(800);
  const first = pane.dataset["tourSubject"];
  assert.equal(pane.dataset["tourFraming"], "searching");
  assert.equal(blocks().length, 0, "nothing is told over a shot that does not show it");
  vi.advanceTimersByTime(1600);
  assert.notEqual(pane.dataset["tourSubject"], first, "the tour moves on to another moment");
  assert.equal(blocks().length, 0);
  dispose();
});

test("a city opened new offers the tour, a story that opens on its subject does not", () => {
  const city = setup({ offer: true, ui: { cityTourOffer: true } as StreetUi });
  vi.advanceTimersByTime(800);
  assert.equal(city.card.hidden, false, "the whole city in view: the card offers the tour");
  assert.equal(city.pane.dataset["tour"], "offer");
  assert.equal(city.card.querySelector(".city-story-play")?.textContent, "Take a tour");
  assert.equal(city.card.querySelector(".city-story-explore")?.textContent, "Explore by myself");
  const help = city.card.querySelector(".city-story-help");
  assert.equal(help?.textContent, "Help me add an agent or org");
  assert.equal(help?.dataset["action"], "shelf");
  help?.click();
  assert.equal(city.card.hidden, true, "choosing help dismisses the card");
  assert.equal(city.pane.dataset["tour"], "exploring");
  city.dispose();
  const escaped = setup({ offer: true, ui: { cityTourOffer: true } as StreetUi });
  vi.advanceTimersByTime(800);
  assert.equal(escaped.card.hidden, false);
  escaped.fire("keydown", { key: "Escape" });
  assert.equal(escaped.card.hidden, true, "Escape dismisses the offer card");
  assert.equal(escaped.pane.dataset["tour"], "exploring");
  escaped.dispose();
  const story = setup({ offer: true, focused: true, ui: { cityTourOffer: true } as StreetUi });
  vi.advanceTimersByTime(5000);
  assert.equal(story.card.hidden, true, "no card over the café, flat or newsroom the story opens on");
  assert.equal(story.pane.dataset["tour"], undefined);
  story.dispose();
});

test("the world builder pauses the world: no tour plays or is offered over it", () => {
  const mode = (name: string): void => {
    const event = new CustomEvent("noopolis:world-mode", { detail: { mode: name } }) as unknown as StubEvent;
    for (const fn of windowListeners.get("noopolis:world-mode") ?? []) fn(event);
  };
  const offered = setup({ offer: true, ui: { cityTourOffer: true } as StreetUi });
  mode("edit");
  vi.advanceTimersByTime(5000);
  assert.equal(offered.card.hidden, true, "the card waits while the builder is open");
  mode("live");
  vi.advanceTimersByTime(800);
  assert.equal(offered.card.hidden, false, "and offers the tour once the world plays again");
  mode("edit");
  assert.equal(offered.card.hidden, true, "opening the builder takes the card away");
  offered.dispose();
  const touring = setup();
  assert.equal(touring.director.active, true);
  mode("edit");
  assert.equal(touring.director.active, false, "the builder stops a playing tour");
  touring.dispose();
  const building = setup({ ui: { cityTourPlaying: true, worldBuilderOpen: true } as StreetUi });
  assert.equal(building.director.active, false, "a view mounted under the builder does not pick the tour up");
  building.dispose();
});

// A storyteller that answers only when the test says so, and remembers when and what it was asked.
function teller() {
  const asks: { ask: StoryAsk; signal: AbortSignal; at: number; answer(text: string): void }[] = [];
  const tell: StoryTeller = (ask, signal) => new Promise(resolve => asks.push({ ask, signal, at: performance.now(), answer: resolve }));
  return { tell, asks };
}
const sceneOf = (ask: StoryAsk | undefined): string => /Now we see: (.*)\.\n/.exec(ask?.turns.at(-1) ?? "")?.[1] ?? "";
// Plays until `done` or a time out, one tour step at a time.
function playUntil(done: () => boolean, ms = 600000): void {
  for (let t = 0; t < ms && !done(); t += 200) vi.advanceTimersByTime(200);
}

test("a late reply from the storyteller takes the authored narration's place; one after its chapter is dropped", async () => {
  const { tell, asks } = teller();
  const { pane, blocks, text, dispose } = setup({ tell });
  assert.equal(asks.length, 1, "the first chapter is asked for as the camera sets off");
  vi.advanceTimersByTime(1000);
  const authored = text(blocks()[0]);
  assert.equal(blocks()[0]?.dataset["source"], "authored", "the camera landed first: the authored narration shows at once");
  const story = "Our tour opens here. " + sceneOf(asks[0]?.ask) + ".";
  asks[0]?.answer(story);
  await vi.advanceTimersByTimeAsync(0);
  assert.notEqual(story, authored);
  assert.equal(text(blocks()[0]), story, "the storyteller's words take its place");
  assert.equal(blocks()[0]?.dataset["source"], "model");
  playUntil(() => pane.dataset["tourChapters"] === "2");
  const late = asks[1];
  assert.ok(late);
  playUntil(() => pane.dataset["tourChapters"] === "3");
  assert.equal(late.signal.aborted, true, "a chapter that ends drops its call");
  late.answer("Our tour goes on. " + sceneOf(late.ask) + ".");
  await vi.advanceTimersByTimeAsync(0);
  assert.equal(blocks().filter(b => b.dataset["source"] === "model").length, 1, "and a reply after it changes nothing");
  dispose();
});

test("the next chapter is asked for while the one on screen closes, so its words are ready when the camera lands", () => {
  const { tell, asks } = teller();
  const { pane, dispose } = setup({ tell });
  playUntil(() => pane.dataset["tourChapters"] === "2");
  const asked = asks[1]?.at ?? Infinity;
  assert.ok(performance.now() - asked >= 3000, "asked " + Math.round(performance.now() - asked) + " ms before it landed, during the last chapter's close");
  dispose();
});

test("a chapter asked for ahead is dropped when the frame no longer shows its moment", () => {
  const { tell, asks } = teller();
  const { director, pane, blocks, dispose } = setup({ tell });
  playUntil(() => asks.length === 2);
  assert.equal(pane.dataset["tourChapters"], "1", "asked ahead while the first chapter plays");
  const subjects = new Set([pane.dataset["tourSubject"]]);
  director.frame({ agents: [], vehicles: [] });
  playUntil(() => { subjects.add(pane.dataset["tourSubject"]); return false; }, 60000);
  assert.equal(subjects.size, 1, "the camera never heads for what the frame no longer shows");
  assert.equal(blocks().length, 1, "and nothing more is told");
  assert.equal(asks[1]?.signal.aborted, true);
  dispose();
});

test("the tour ends after its chapters with the choice to watch again, and starts over from the first", () => {
  const { pane, story, fire, dispose } = setup();
  playUntil(() => pane.dataset["tour"] === "complete");
  assert.equal(pane.dataset["tour"], "complete");
  assert.equal(pane.dataset["tourChapters"], String(TOUR_CHAPTERS));
  assert.equal(story.hidden, false, "the card stays with its closing words");
  assert.equal(pane.querySelector(".city-story-end")?.hidden, false);
  assert.equal(paces().at(-1), null, "the viewer's speed comes back");
  pane.querySelector(".city-story-replay")?.click();
  assert.equal(pane.dataset["tour"], "playing");
  vi.advanceTimersByTime(1000);
  assert.equal(pane.querySelector(".city-story-step")?.textContent, "Chapter 1 of " + TOUR_CHAPTERS);
  fire("keydown", { key: "Escape" });
  dispose();
});

// Someone with a trip from home, and frames of them a minute before it at home and a minute after on their way.
function homeLeaver() {
  const households = new Set(project.teams.filter(t => t.groupType === "Household").map(t => t.id));
  const home = (p: (typeof project.people)[number]) => p.teamIds.find(id => households.has(id));
  const person = project.people.find(p => p.trips?.some(t => t.from === home(p)));
  const trip = person?.trips?.find(t => t.from === home(person));
  assert.ok(person && trip);
  const [h = 0, m = 0] = trip.departure.split(":").map(Number), base = fixture as { agents: { id: string }[]; daylight: object };
  const frameAt = (minute: number, agent: object) => ({ ...base, daylight: { ...base.daylight, minute },
    agents: [...base.agents.filter(a => a.id !== person.id), { id: person.id, ...agent }] });
  return { person, home: frameAt(h * 60 + m - 1, { place: trip.from }), away: frameAt(h * 60 + m + 1, { from: trip.from, to: trip.to, progress: .1, at: [0, 0, 0, 0] }) };
}

test("the camera changes shot when the same person's next step begins: from the close-up at home to the walk", () => {
  const { person, home, away } = homeLeaver(), shots: ShotMode[] = [];
  const { director, pane, aims, dispose } = setup({ people: [person.id], first: home, shot: mode => shots.push(mode) });
  vi.advanceTimersByTime(1000);
  assert.equal(pane.dataset["tourChapter"], "home");
  assert.deepEqual(shots, ["closeup"]);
  director.frame(away);
  playUntil(() => pane.dataset["tourChapter"] === "walk", 60000);
  vi.advanceTimersByTime(400);
  assert.equal(pane.dataset["tourChapter"], "walk");
  assert.equal(shots.at(-1), "shoulder", "a new shot for the new step: " + shots.join(", "));
  assert.equal(aims.filter(id => id === person.id).length, 1, "the camera stays on them: one follow, no new flight");
  dispose();
});

test("while the person followed stays put, the tour waits for them between the city's other moments", () => {
  const { person, home } = homeLeaver();
  const { pane, stops, dispose } = setup({ people: [person.id], first: home });
  vi.advanceTimersByTime(1000);
  assert.equal(pane.dataset["tourChapter"], "home");
  const initial = stops.length;
  playUntil(() => pane.dataset["tourFraming"] === "waiting", 120000);
  assert.equal(stops.length, initial, "a gap must not close the roof over the resident");
  // Their chapter ends, the tour waits, a moment of the city fills the wait, and then it waits for them again.
  const seen = new Set<string>();
  playUntil(() => { seen.add(pane.dataset["tourChapters"] + "/" + pane.dataset["tourFraming"]); return pane.dataset["tourChapters"] === "3"; }, 400000);
  assert.ok(seen.has("1/waiting") && seen.has("2/waiting"), "a wait after each chapter: " + [...seen].join(" "));
  dispose();
});

test("a subject behind the story card is not in the shot", () => {
  assert.equal(inShot({ x: 700, y: 700 }, 1400, 850), true);
  assert.equal(inShot({ x: 700, y: 700 }, 1400, 850, 240), false, "the card covers the bottom 240 pixels");
  assert.equal(inShot({ x: 700, y: 420 }, 1400, 850, 240), true);
});
