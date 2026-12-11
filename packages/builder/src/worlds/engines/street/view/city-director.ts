// The city tour of a real map: once the live city plays, a small card offers the tour or free exploring. The tour is a
// director over the street follow camera: it finds a moment in the live frame (city-moments.ts), follows its body with
// the follow's own flights, captions it, and moves on. A caption shows only once the camera has landed on its subject
// and the subject is in the shot; a moment whose subject the camera cannot see is skipped. Only a deliberate act hands
// the camera back where it is (Stop, Escape, a drag, the wheel); a stray click on the world does nothing. "Resume tour"
// picks up again from there.
import type { Society } from "@noopolis/model";
import { momentWorld, type MomentTransit } from "./city-moment-world.ts";
import { findMoments, type Moment, type MomentKind, type MomentSubject } from "./city-moments.ts";
import { storyChapter, type Chapter } from "./city-story-chapter.ts";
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
  /** Whether the camera shows a subject now: in the shot, drawn, not gone indoors out of sight. */
  visible(subject: MomentSubject): boolean;
  /** Whether the camera is still flying to what it follows: a hold waits for it to land. */
  flying(): boolean;
  /** Whether the view draws a vehicle now: the tour shows only what can be seen. */
  drawn(vehicleId: string): boolean;
  signal: AbortSignal;
}
export interface CityDirector {
  frame(raw: unknown): void; stop(): void; readonly active: boolean;
  /** True while the tour itself moves the camera, so the view can tell its own follow from the viewer's. */
  readonly steering: boolean;
}

// The order chapters take turns in; a kind with nothing to show now is skipped.
const ORDER: readonly MomentKind[] = ["board", "journey", "chat", "ride", "commute"];
// A subject not in the shot this long after the camera lands is skipped; a press that moves this far is a drag.
const STEP_MS = 200, SPOKE_MS = 30000, LIFTOFF_MS = 600, UNSEEN_MS = 1200, DRAG_PX = 6;
// The clock's pace while the tour plays (`noopolis:tour-pace`, the live dock's usePlaybackSpeed): at ten times real
// time a tram stands at its stop for seconds and a walker crosses the shot in a few, so a shot can hold them. Faster,
// a stop's whole swap passes between two frames. When the tour stops the viewer's own speed comes back.
const PACE = 10;
const pace = (speed: number | null): boolean => window.dispatchEvent(new CustomEvent("noopolis:tour-pace", { detail: { speed } }));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}
const entryOf = (subject: MomentSubject): FollowEntry => ({ id: subject.id, name: subject.name, type: subject.type,
  ...(subject.vehicleId ? { vehicleId: subject.vehicleId } : {}), ...(subject.span ? { span: subject.span } : {}) });

export function cityDirector({ pane, ui, project, transit, offer, follow, look, visible, flying, drawn, signal }: CityDirectorOptions): CityDirector {
  const world = { ...momentWorld(project, transit), drawn }, title = project.name;
  const card = el("div", "city-story-card"), strip = el("div", "city-story");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Explore " + title);
  const play = el("button", "city-story-play", "Play the tour"), explore = el("button", "city-story-explore", "Explore by myself");
  const choices = el("div", "city-story-choices");
  choices.append(play, explore);
  card.append(el("strong", "city-story-title", title + " is live"), el("p", "city-story-text", "Watch real moments in the city, or look around on your own."), choices);
  const caption = el("p", "city-story-caption"), resume = el("button", "city-story-resume", "Resume tour");
  const end = el("button", "city-story-stop", "Stop tour");
  caption.setAttribute("aria-live", "polite");
  for (const button of [play, explore, resume, end]) button.type = "button";
  strip.append(caption, end, resume);
  card.hidden = strip.hidden = caption.hidden = resume.hidden = end.hidden = true;
  pane.append(card, strip);

  let raw: unknown, active = false, chapter: Chapter | null = null, following: string | null = null, timer = 0, turn = 0;
  let prefix = "", offered = !offer || !ui.cityTourOffer || !!project.worldFocus, steering = false, unseen = 0, shown = false;
  // The world builder pauses the world (`noopolis:world-mode`): no tour plays or is offered over it.
  let editing = !!ui.worldBuilderOpen;
  // Chapter time runs only while the camera is on its subject: a flight to it does not eat the moment, and the caption
  // changes when the camera lands, so every caption is seen over what it tells.
  let clock = 0, lastNow = 0, aimedAt = 0, airborne = false;
  const used = new Set<string>(), recent: string[] = [], spoke = new Map<string, number>();
  const state = (name: string): void => { pane.dataset["tour"] = name; };

  // The caption tells only what the shot shows: empty text hides it while the camera flies or looks for its subject.
  function show(text: string): void {
    strip.hidden = end.hidden = false;
    resume.hidden = true;
    caption.hidden = !text;
    if (text) shown = true;
    if (text && caption.textContent !== text) caption.textContent = text;
  }
  function aim(subject: MomentSubject | null, now: number): void {
    const id = subject ? subject.type + "/" + subject.id : null;
    // Held mid-flight, the camera would stop far above the city: it lands on what it followed first.
    if (id === following || (!subject && flying())) return;
    following = id;
    steering = true;
    try {
      if (subject) { aimedAt = now; airborne = true; unseen = 0; pane.dataset["tourSubject"] = subject.id; }
      if (subject?.type === "spot") { follow.stop(); look(subject); }
      else if (subject) follow.follow(entryOf(subject));
      else follow.stop();
    } finally { steering = false; }
  }
  function pick(now: number): Chapter | null {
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
      const next = storyChapter(moment, world, now, handover ? prefix : "");
      prefix = kind === "journey" ? "Meanwhile, " : "";
      pane.dataset["tourChapter"] = kind;
      return next;
    }
    return null;
  }
  function step(now: number): void {
    if (!active || raw === undefined) return;
    // A follow takes off on the next drawn frame: until then, or while it flies, the camera has not landed.
    if (airborne && !flying() && now - aimedAt > LIFTOFF_MS) airborne = false;
    if (!airborne) clock += now - (lastNow || now);
    lastNow = now;
    chapter ??= pick(clock);
    // Between moments the camera holds still where it is; its caption went with the moment it told.
    if (!chapter) {
      aim(null, now);
      pane.dataset["tourFraming"] = "waiting";
      return show(shown ? "" : "Watching the city");
    }
    const view = chapter.step(raw, clock);
    aim(view.subject, now);
    const seen = !airborne && (!view.subject || visible(view.subject));
    // Landed, and the subject is not in the shot (indoors, behind the edge of the drawn city, gone): skip the moment.
    unseen = seen || airborne ? 0 : unseen || now;
    pane.dataset["tourFraming"] = airborne ? "flying" : seen ? "framed" : "searching";
    show(seen ? view.caption : "");
    if (view.done || (unseen && now - unseen > UNSEEN_MS)) { chapter = null; step(now); }
  }
  function start(): void {
    card.hidden = true;
    active = true;
    chapter = null;
    following = null;
    lastNow = 0;
    airborne = false;
    state("playing");
    ui.cityTourPlaying = true;
    shown = false;
    pace(PACE);
    clearInterval(timer);
    // Paced by the wall clock, not by frames: at the slowest speed a tick comes every few seconds.
    timer = window.setInterval(() => step(performance.now()), STEP_MS);
    step(performance.now());
  }
  function stop(): void {
    if (!active) return;
    active = false;
    ui.cityTourPlaying = false;
    clearInterval(timer);
    pace(null);
    chapter = null;
    following = null;
    follow.stop();
    state("stopped");
    delete pane.dataset["tourChapter"];
    delete pane.dataset["tourFraming"];
    strip.hidden = resume.hidden = false;
    caption.hidden = end.hidden = true;
  }
  function choose(tour: boolean): void {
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
  play.addEventListener("click", () => choose(true), { signal });
  explore.addEventListener("click", () => choose(false), { signal });
  resume.addEventListener("click", start, { signal });
  end.addEventListener("click", stop, { signal });
  bindTourInput(pane, () => active, stop, signal);
  window.addEventListener("noopolis-mind-voice", (event) => {
    const agent = event instanceof CustomEvent && typeof event.detail?.agent === "string" ? event.detail.agent : undefined;
    if (agent) spoke.set(agent, performance.now());
  }, { signal });
  signal.addEventListener("abort", () => { if (active) pace(null); active = false; clearInterval(timer); card.remove(); strip.remove(); delete pane.dataset["tour"]; delete pane.dataset["tourChapter"]; delete pane.dataset["tourSubject"]; delete pane.dataset["tourFraming"]; }, { once: true });

  return {
    frame(next) {
      raw = next;
      if (ui.cityTourPlaying && !active && !editing) start();
    },
    stop,
    get active() { return active; },
    get steering() { return steering; },
  };
}

// What the viewer's hands do to a playing tour: Escape, an arrow, the wheel or a drag on the world stop it and keep the camera
// where it is; a click on the world without a drag is swallowed, so it neither stops the tour nor opens what it hit.
function bindTourInput(pane: HTMLElement, playing: () => boolean, stop: () => void, signal: AbortSignal): void {
  const space = pane.querySelector(".orbit-space") ?? pane;
  const onWorld = (target: EventTarget | null): boolean => target instanceof Element && space.contains(target) &&
    !target.closest("button, a, input, select, textarea, [role=dialog], .city-story");
  let press: { x: number; y: number } | null = null, dragged = false;
  const opts = { capture: true, signal };
  window.addEventListener("pointerdown", (e) => { press = playing() && onWorld(e.target) ? { x: e.clientX, y: e.clientY } : null; dragged = false; }, opts);
  window.addEventListener("pointermove", (e) => {
    if (!press || !playing() || Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_PX) return;
    dragged = true;
    press = null;
    stop();
  }, opts);
  window.addEventListener("pointerup", () => { press = null; }, opts);
  window.addEventListener("click", (e) => {
    if (!playing() || dragged || !onWorld(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  }, opts);
  window.addEventListener("wheel", (e) => { if (playing() && onWorld(e.target)) stop(); }, { ...opts, passive: true });
  // Escape, and the arrows that pan or turn the camera; other keys (a pause, a speed) leave the tour playing.
  window.addEventListener("keydown", (e) => { if (playing() && (e.key === "Escape" || e.key.startsWith("Arrow"))) stop(); }, opts);
}
