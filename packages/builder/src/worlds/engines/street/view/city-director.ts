// The city tour of a real map: once the live city plays, a small card offers the tour or free exploring. The tour is a
// director over the street follow camera. It follows two or three people through their day (city-tour-plot.ts): each
// chapter is a step of one of their days, and between their steps the clock runs fast. Where the city has no one to
// follow, it finds a moment in the live frame (city-moments.ts), follows its body with
// the follow's own flights, tells it on the story card (city-story-card.ts), and moves on, for a set number of chapters.
// A chapter is told only once the camera has landed on its subject and the subject is in the shot, clear of the card; a
// moment whose subject the camera cannot see is skipped. Its narration is asked of the storyteller (city-story-voice.ts)
// when the chapter is chosen, before the last one ends where it can, so the camera never waits for words. Each chapter
// asks for the shot that tells it best (city-tour-shots.ts). The viewer may orbit, zoom or switch shots while it plays:
// the tour keeps telling and takes the camera again at the next chapter. Only Stop or Escape ends it and hands the camera
// back where it is; a stray click on the world does nothing. "Resume tour" picks up again from there.
import type { Society } from "@noopolis/model";
import type { ShotMode } from "../layout/street-shot.ts";
import { momentWorld, type MomentTransit } from "./city-moment-world.ts";
import { findMoments, type Moment, type MomentKind, type MomentSubject } from "./city-moments.ts";
import type { CityFilm } from "./city-film.ts";
import { storyCard, type StoryCard, type StoryChapterBlock } from "./city-story-card.ts";
import { lifeChapter } from "./city-life-chapter.ts";
import { storyChapter, type Chapter } from "./city-story-chapter.ts";
import { storyClock, storyFacts, type StoryFacts } from "./city-story-facts.ts";
import { narrate, type Narration, type StoryTeller } from "./city-story-voice.ts";
import { bindTourInput } from "./city-tour-input.ts";
import { tourPlot } from "./city-tour-plot.ts";
import { chapterShot } from "./city-tour-shots.ts";
import type { FollowEntry, StreetUi } from "./street-view-types.ts";

export interface CityDirectorOptions {
  pane: HTMLElement;
  ui: StreetUi;
  project: Society;
  transit: MomentTransit | undefined;
  /** Offer the card if the project was just opened new (`ui.cityTourOffer`) on the whole city, not on its subject
   *  (`worldFocus`, a story that opens on a place). */
  offer: boolean;
  follow: { follow(entry: FollowEntry): void; stop(): void };
  /** Frames a still spot on the ground (a stop) and holds there. */
  look(subject: MomentSubject): void;
  /** Whether the camera shows a subject now: in the shot, clear of the bottom `covered` pixels, drawn, not gone indoors. */
  visible(subject: MomentSubject, covered: number): boolean;
  /** Whether the camera is still flying to what it follows: a hold waits for it to land. */
  flying(): boolean;
  /** Whether the view draws a vehicle now: the tour shows only what can be seen. */
  drawn(vehicleId: string): boolean;
  /** The storyteller model; without one every chapter keeps its authored narration. */
  tell?: StoryTeller | undefined;
  /** Asks the camera for a shot of the next subject (before `follow` or `look` takes it there). */
  shot?(mode: ShotMode): void;
  /** The city's tour as a short film (city-film.ts), when the design has a family story to tell: it plays instead of
   *  the chapters, on the same card, and calls `ended` when it is over. It moves the camera through `steer`, so the
   *  follow it starts is the tour's own and does not stop it. */
  film?: ((card: StoryCard, ended: () => void, steer: (move: () => void) => void) => CityFilm | undefined) | undefined;
  signal: AbortSignal;
}
export interface CityDirector {
  frame(raw: unknown): void; stop(): void; readonly active: boolean;
  /** The viewer took the camera (a shot, an orbit, a zoom): the tour leaves it to them until its next chapter. */
  viewerShot(): void;
  /** True while the tour itself moves the camera, so the view can tell its own follow from the viewer's. */
  readonly steering: boolean;
}

// The order chapters take turns in; a kind with nothing to show now is skipped.
const ORDER: readonly MomentKind[] = ["board", "journey", "chat", "ride", "commute"];
// A subject not in the shot this long after the camera lands is skipped. A chapter chosen ahead keeps this long.
const STEP_MS = 200, SPOKE_MS = 30000, LIFTOFF_MS = 600, UNSEEN_MS = 1200, AHEAD_MS = 15000;
/** The chapters a tour tells before it ends. */
export const TOUR_CHAPTERS = 8;
// The scenes the storyteller hears from before, to tie the story together.
const EARLIER = 3;
// A step of someone's day that goes on past its time is kept this long while nothing else is there to show.
const KEEP_MS = 60000;
// How long the tour waits on the people it follows before it shows something else of the city meanwhile.
const FILL_MS = 15000, FAST_FILL_MS = 60000;
// The clock's pace while the tour plays (`noopolis:tour-pace`, the live dock's usePlaybackSpeed): at ten times real
// time a tram stands at its stop for seconds and a walker crosses the shot in a few, so a shot can hold them. Faster,
// a stop's whole swap passes between two frames. When the tour stops the viewer's own speed comes back.
const PACE = 10, FAST = 60;
const pace = (speed: number | null): boolean => window.dispatchEvent(new CustomEvent("noopolis:tour-pace", { detail: { speed } }));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}
const entryOf = (subject: MomentSubject): FollowEntry => ({ id: subject.id, name: subject.name, type: subject.type,
  ...(subject.vehicleId ? { vehicleId: subject.vehicleId } : {}), ...(subject.span ? { span: subject.span } : {}) });

// A chapter chosen and asked for, before it plays.
interface Plan { moment: Moment; lead: string; facts: StoryFacts; told: Narration; at: number }
// The chapter playing: once landed, its block on the card and the caption it opened with.
interface Playing { chapter: Chapter; plan: Plan; from: number; block?: StoryChapterBlock; opening?: string; last?: string }

export function cityDirector({ pane, ui, project, transit, offer, follow, look, visible, flying, drawn, tell, shot, film: filmOf, signal }: CityDirectorOptions): CityDirector {
  const world = { ...momentWorld(project, transit), drawn }, title = project.name, plot = tourPlot(project.people.map(p => p.id), world);
  const card = el("div", "city-story-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Explore " + title);
  const play = el("button", "city-story-play", "Play the tour"), explore = el("button", "city-story-explore", "Explore by myself");
  const choices = el("div", "city-story-choices");
  choices.append(play, explore);
  card.append(el("strong", "city-story-title", title + " is live"), el("p", "city-story-text", "Watch real moments in the city, or look around on your own."), choices);
  for (const button of [play, explore]) button.type = "button";
  card.hidden = true;
  pane.append(card);
  const story = storyCard(pane);
  let film: CityFilm | null | undefined;
  const steer = (move: () => void): void => {
    steering = true;
    try { move(); } finally { steering = false; }
  };

  let raw: unknown, active = false, current: Playing | null = null, ahead: Plan | null = null, following: string | null = null, timer = 0, turn = 0;
  let prefix = "", offered = !offer || !ui.cityTourOffer || !!project.worldFocus, steering = false, unseen = 0, told = 0, part = "";
  // The world builder pauses the world (`noopolis:world-mode`): no tour plays or is offered over it.
  let editing = !!ui.worldBuilderOpen;
  // Chapter time runs only while the camera is on its subject: a flight to it does not eat the moment, and the story
  // goes on when the camera lands, so every line is read over what it tells.
  let clock = 0, lastNow = 0, aimedAt = 0, airborne = false, taken = false, walks = 0, fast = false, later = false;
  // The shot the tour asked for last, whom the last landed chapter followed, and everyone it has told of.
  let lastShot: ShotMode | undefined, previous: string | undefined, shotFor: string | undefined, gapFrom = 0;
  const met = new Set<string>();
  const used = new Set<string>(), recent: string[] = [], spoke = new Map<string, number>(), scenes: string[] = [];
  const state = (name: string): void => { pane.dataset["tour"] = name; };

  // Takes the camera to a subject, and asks for the shot that tells the chapter whenever the subject or the chapter changes:
  // the same person's next step may want another shot.
  function aim(subject: MomentSubject | null, now: number): void {
    const id = subject ? subject.type + "/" + subject.id : null, chapter = current?.plan.moment.key, moved = id !== following;
    // Held mid-flight, the camera would stop far above the city: it lands on what it followed first.
    if ((!moved && (!subject || chapter === shotFor)) || (!subject && flying())) return;
    following = id;
    steering = true;
    try {
      if (subject && moved) { aimedAt = now; airborne = true; unseen = 0; pane.dataset["tourSubject"] = subject.id; }
      if (subject && current) {
        if (!taken) shot?.(lastShot = chapterShot(current.plan.moment.kind, subject, walks, lastShot));
        shotFor = chapter;
      }
      if (!moved) return;
      if (subject?.type === "spot") { follow.stop(); look(subject); }
      else if (subject) follow.follow(entryOf(subject));
      else follow.stop();
    } finally { steering = false; }
  }
  // Chooses the next moment and asks for its narration at once: the next step of a followed day, or with no one to
  // follow, the next of the city's moments by kind.
  function choose(now: number): Plan | null {
    const step = plot.next(raw, strangers());
    if (step) return plan(step, "", now);
    // While the people followed keep still, a moment of the city passing fills the wait.
    // Running fast to their next trip, it waits longer: an hour of their day goes by in a minute.
    // Chosen ahead while a chapter still plays, it waits for them.
    const waited = current ? 0 : now - gapFrom;
    return plot.cast.length && waited < (fast ? FAST_FILL_MS : FILL_MS) ? null : chooseMoment(now);
  }
  function chooseMoment(now: number): Plan | null {
    const lately = new Set([...spoke].filter(([, at]) => now - at < SPOKE_MS).map(([id]) => id));
    const moments = findMoments(raw, world, lately).filter(m => !used.has(m.key) && !recent.includes(m.subject.id));
    // After a journey the tour hands over to someone on their own way, if anyone is.
    const handover = prefix ? moments.find(m => m.kind === "ride" || m.kind === "commute") : undefined;
    for (let i = 0; i < ORDER.length; i++) {
      const kind = handover?.kind ?? ORDER[(turn + i) % ORDER.length];
      const moment: Moment | undefined = handover ?? moments.find(m => m.kind === kind);
      if (!moment || !kind) continue;
      turn = (ORDER.indexOf(kind) + 1) % ORDER.length;
      used.add(moment.key);
      recent.push(moment.subject.id);
      if (recent.length > 6) recent.shift();
      const lead = handover ? prefix : "";
      prefix = kind === "journey" ? "Meanwhile, " : "";
      return plan(moment, lead, now);
    }
    return null;
  }
  function plan(moment: Moment, lead: string, now: number): Plan {
    // The time of day is told once, and again when the part of the day changes.
    const time = storyClock(raw), clock = time && time.part !== part ? time : undefined;
    if (clock) part = clock.part;
    // Chosen ahead, it follows the chapter still playing.
    const before = current?.block ? current.plan.moment.who : previous;
    const facts = storyFacts(moment, raw, world, { city: title, index: told, clock, met, previous: before, later });
    const earlier = [...scenes, ...(current?.block ? [sceneOf(current)] : [])].slice(-EARLIER);
    return { moment, lead, facts, told: narrate(facts, title, earlier, tell), at: now };
  }
  // The last two chapters tell of people already met, so the story ends with them.
  const strangers = (): boolean => told < TOUR_CHAPTERS - 2;
  // Whether the frame still shows a chapter chosen ahead, so its words still match the shot.
  function still(plan: Plan): boolean {
    const { moment } = plan;
    if (moment.who) return plot.shows(raw, moment);
    return findMoments(raw, world).some(m => m.kind === moment.kind && m.subject.id === moment.subject.id);
  }
  function begin(plan: Plan): void {
    // A step of a followed person's day plays as their chapter; anything else of the city as a moment of its own.
    const chapter = plan.moment.who ? lifeChapter : storyChapter;
    current = { chapter: chapter(plan.moment, world, clock, plan.lead), plan, from: clock };
    plot.take(plan.moment);
    speed(false);
    pane.dataset["tourChapter"] = plan.moment.kind;
    taken = false;
    if (plan.moment.kind === "commute") walks++;
  }
  // What a landed chapter showed, from its first line to its last.
  const sceneOf = ({ plan, opening, last }: Playing): string =>
    plan.facts.scene + (last && last !== opening ? ", then " + last.charAt(0).toLowerCase() + last.slice(1) : "");
  // The chapter is over: what it showed joins the story the next ones are told after.
  function close(): void {
    if (!current) return;
    current.plan.told.cancel();
    if (current.block) scenes.push(sceneOf(current));
    current = null;
    gapFrom = clock;
  }
  function step(now: number): void {
    if (!active || raw === undefined) return;
    // A follow takes off on the next drawn frame: until then, or while it flies, the camera has not landed.
    if (airborne && !flying() && now - aimedAt > LIFTOFF_MS) airborne = false;
    if (!airborne) clock += now - (lastNow || now);
    lastNow = now;
    if (!current) {
      // A chapter chosen ahead plays only while the frame still shows its moment, so its words still match the shot.
      const kept = ahead && clock - ahead.at < AHEAD_MS && still(ahead);
      if (!kept) ahead?.told.cancel();
      const plan = kept ? ahead : choose(clock);
      ahead = null;
      if (plan) begin(plan);
    }
    // Between moments the camera holds still where it is; while no one followed is about to do anything, time runs fast.
    if (!current) {
      aim(null, now);
      pane.dataset["tourFraming"] = "waiting";
      speed(plot.cast.length > 0 && plot.idle(raw));
      return story.playing(fast ? "A little later…" : "Watching the city");
    }
    const view = current.chapter.step(raw, clock);
    aim(view.subject, now);
    // A camera the viewer moves shows what they chose: the moment plays on whether its subject is in their shot or not.
    const seen = !airborne && (!view.subject || taken || visible(view.subject, story.covers()));
    // Landed, and the subject is not in the shot (indoors, behind the edge of the drawn city, gone): skip the moment.
    unseen = seen || airborne ? 0 : unseen || now;
    pane.dataset["tourFraming"] = airborne ? "flying" : seen ? "framed" : "searching";
    if (seen && !current.block) land(current, view.caption);
    if (seen && current.block) {
      current.last = view.caption;
      story.now(view.caption === current.opening ? "" : view.caption);
    }
    // The next chapter is chosen and asked for while this one closes, so its words are ready when the camera lands.
    if (view.closing && current.block && !ahead && told < TOUR_CHAPTERS) ahead = choose(clock);
    // A step of someone's day that runs on is kept while there is nothing else to show.
    const keep = view.done && !!view.ongoing && !!current.block && clock - current.from < KEEP_MS && !(unseen && now - unseen > UNSEEN_MS) &&
      !plot.next(raw, strangers());
    if (!keep && (view.done || (unseen && now - unseen > UNSEEN_MS))) {
      const landed = !!current.block;
      close();
      if (landed && told >= TOUR_CHAPTERS) return finish();
      step(now);
    }
  }
  function land(playing: Playing, caption: string): void {
    told += 1;
    const who = playing.plan.moment.who;
    if (who) met.add(who);
    previous = who;
    later = false;
    playing.opening = caption;
    const { facts, told: narration } = playing.plan;
    const block = story.chapter(told, TOUR_CHAPTERS, facts.title, narration.text(), narration.source);
    narration.onReply(text => block.swap(text));
    playing.block = block;
    pane.dataset["tourChapters"] = String(told);
    pane.dataset["tourCast"] = plot.cast.join(" ");
  }
  // The clock's pace: the tour's own, or fast while the story waits for its people.
  function speed(run: boolean): void {
    if (run === fast) return;
    fast = run;
    // The wait for the people followed starts over at the new pace: slowed down for their trip, it is theirs to fill.
    gapFrom = clock;
    later ||= run;
    pace(run ? FAST : PACE);
    pane.dataset["tourPace"] = run ? "fast" : "tour";
  }
  function halt(): void {
    active = false;
    fast = false;
    ui.cityTourPlaying = false;
    clearInterval(timer);
    film?.stop();
    pace(null);
    close();
    ahead?.told.cancel();
    ahead = null;
    following = null;
    follow.stop();
    delete pane.dataset["tourChapter"];
    delete pane.dataset["tourFraming"];
  }
  function finish(): void {
    halt();
    state("complete");
    story.ended("That is the end of our tour. " + title + " keeps going on its own, so watch it again or look around by yourself.");
  }
  function start(): void {
    card.hidden = true;
    // A finished tour starts over; a stopped one goes on from its chapter.
    if (told >= TOUR_CHAPTERS) { told = 0; part = ""; scenes.length = 0; met.clear(); previous = lastShot = undefined; plot.reset(); story.reset(); }
    active = true;
    if (film === undefined) {
      film = filmOf?.(story, () => finish(), steer) ?? null;
      film?.frame(raw);
    }
    if (film) {
      story.reset();
      state("playing");
      ui.cityTourPlaying = true;
      story.playing();
      return film.play();
    }
    current = null;
    gapFrom = clock;
    following = null;
    lastNow = 0;
    airborne = false;
    state("playing");
    ui.cityTourPlaying = true;
    story.playing();
    pace(PACE);
    clearInterval(timer);
    // Paced by the wall clock, not by frames: at the slowest speed a tick comes every few seconds.
    timer = window.setInterval(() => step(performance.now()), STEP_MS);
    step(performance.now());
  }
  function stop(): void {
    if (!active) return;
    halt();
    state("stopped");
    story.paused();
  }
  function answer(tour: boolean): void {
    card.hidden = true;
    if (tour) start();
    else state("exploring");
  }
  // The card waits for the city to play with nothing left loading (no loading line, no map tile on its way) and no
  // world builder open.
  let waiting = 0;
  function wait(): void {
    clearInterval(waiting);
    waiting = window.setInterval(() => {
      if (editing || raw === undefined || document.querySelector(".load-progress") || (pane.dataset["mapTilesPending"] ?? "0") !== "0") return;
      clearInterval(waiting);
      offered = true;
      ui.cityTourOffer = false;
      card.hidden = false;
      state("offer");
    }, 400);
  }
  if (!offered) wait();
  window.addEventListener("noopolis:world-mode", (event) => {
    editing = event instanceof CustomEvent && (event.detail as { mode?: unknown } | null)?.mode === "edit";
    if (!editing) return;
    stop();
    // A card still waiting for its answer comes back once the builder closes.
    if (!card.hidden) { card.hidden = true; delete pane.dataset["tour"]; wait(); }
  }, { signal });
  signal.addEventListener("abort", () => clearInterval(waiting), { once: true });
  play.addEventListener("click", () => answer(true), { signal });
  explore.addEventListener("click", () => answer(false), { signal });
  story.resume.addEventListener("click", start, { signal });
  story.replay.addEventListener("click", start, { signal });
  story.explore.addEventListener("click", () => { story.hide(); state("exploring"); }, { signal });
  story.stop.addEventListener("click", stop, { signal });
  bindTourInput(pane, () => active, stop, () => { taken = true; }, signal);
  window.addEventListener("noopolis-mind-voice", (event) => {
    const agent = event instanceof CustomEvent && typeof event.detail?.agent === "string" ? event.detail.agent : undefined;
    if (agent) spoke.set(agent, performance.now());
  }, { signal });
  signal.addEventListener("abort", () => {
    if (active) pace(null);
    active = false;
    clearInterval(timer);
    current?.plan.told.cancel();
    ahead?.told.cancel();
    card.remove();
    story.remove();
    for (const key of ["tour", "tourChapter", "tourSubject", "tourFraming", "tourChapters", "tourPace", "tourCast"]) delete pane.dataset[key];
  }, { once: true });

  return {
    frame(next) {
      raw = next;
      film?.frame(next);
      if (ui.cityTourPlaying && !active && !editing) start();
    },
    stop,
    viewerShot() { if (active) { taken = true; film?.viewerShot(); } },
    get active() { return active; },
    get steering() { return steering; },
  };
}
