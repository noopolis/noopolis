// The city tour of a real map: once the live city plays, a small card offers the tour or free exploring. The tour is a
// director over the street follow camera: it finds a moment in the live frame (city-moments.ts), follows its body with
// the follow's own flights, captions it, and moves on. Any click, drag, wheel or key hands the camera back where it is;
// "Resume tour" picks up again from there.
import type { Society } from "@noopolis/model";
import type { StreetTransit } from "../layout/street-scene.ts";
import { momentWorld } from "./city-moment-world.ts";
import { findMoments, type Moment, type MomentKind, type MomentSubject } from "./city-moments.ts";
import { storyChapter, type Chapter } from "./city-story-chapter.ts";
import type { FollowEntry, StreetUi } from "./street-view-types.ts";

export interface CityDirectorOptions {
  pane: HTMLElement;
  ui: StreetUi;
  project: Society;
  transit: StreetTransit | undefined;
  /** Offer the card if the project was just opened new (`ui.cityTourOffer`): the whole city is in view. */
  offer: boolean;
  follow: { follow(entry: FollowEntry): void; stop(): void };
  /** Whether the camera is still flying to what it follows: a hold waits for it to land. */
  flying(): boolean;
  /** Whether the view draws a vehicle now: the tour shows only what can be seen. */
  drawn(vehicleId: string): boolean;
  signal: AbortSignal;
}
export interface CityDirector { frame(raw: unknown): void; stop(): void; readonly active: boolean }

// The order chapters take turns in; a kind with nothing to show now is skipped.
const ORDER: readonly MomentKind[] = ["board", "journey", "chat", "ride", "commute"];
const STEP_MS = 200, SPOKE_MS = 30000, LIFTOFF_MS = 600, INPUTS = ["pointerdown", "wheel", "keydown", "dragstart"] as const;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}
const entryOf = (subject: MomentSubject): FollowEntry =>
  ({ id: subject.id, name: subject.name, type: subject.type, ...(subject.vehicleId ? { vehicleId: subject.vehicleId } : {}) });

export function cityDirector({ pane, ui, project, transit, offer, follow, flying, drawn, signal }: CityDirectorOptions): CityDirector {
  const world = { ...momentWorld(project, transit), drawn }, title = project.name;
  const card = el("div", "city-story-card"), strip = el("div", "city-story");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Explore " + title);
  const play = el("button", "city-story-play", "Play the tour"), explore = el("button", "city-story-explore", "Explore by myself");
  const choices = el("div", "city-story-choices");
  choices.append(play, explore);
  card.append(el("strong", "city-story-title", title + " is live"), el("p", "city-story-text", "Watch real moments in the city, or look around on your own."), choices);
  const caption = el("p", "city-story-caption"), resume = el("button", "city-story-resume", "Resume tour");
  caption.setAttribute("aria-live", "polite");
  for (const button of [play, explore, resume]) button.type = "button";
  strip.append(caption, resume);
  card.hidden = strip.hidden = caption.hidden = resume.hidden = true;
  pane.append(card, strip);

  let raw: unknown, active = false, chapter: Chapter | null = null, following: string | null = null, timer = 0, turn = 0;
  let prefix = "", offered = !offer || !ui.cityTourOffer;
  // Chapter time runs only while the camera is on its subject: a flight to it does not eat the moment, and the caption
  // changes when the camera lands, so every caption is seen over what it tells.
  let clock = 0, lastNow = 0, aimedAt = 0, airborne = false;
  const used = new Set<string>(), recent: string[] = [], spoke = new Map<string, number>();
  const state = (name: string): void => { pane.dataset["tour"] = name; };

  function show(text: string): void {
    strip.hidden = caption.hidden = false;
    resume.hidden = true;
    if (caption.textContent !== text) caption.textContent = text;
  }
  function aim(subject: MomentSubject | null, now: number): void {
    const id = subject ? subject.type + "/" + subject.id : null;
    // Held mid-flight, the camera would stop far above the city: it lands on what it followed first.
    if (id === following || (!subject && flying())) return;
    following = id;
    if (subject) { aimedAt = now; airborne = true; }
    if (subject) follow.follow(entryOf(subject));
    else follow.stop();
    if (subject) pane.dataset["tourSubject"] = subject.id;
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
    // Between moments the camera stays on what it showed last, and so does the caption.
    if (!chapter) return show(caption.textContent || "Watching the city");
    const view = chapter.step(raw, clock);
    aim(view.subject, now);
    pane.dataset["tourFraming"] = airborne ? "flying" : "framed";
    if (!airborne || !caption.textContent) show(view.caption);
    if (view.done) { chapter = null; step(now); }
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
    chapter = null;
    following = null;
    follow.stop();
    state("stopped");
    delete pane.dataset["tourChapter"];
    delete pane.dataset["tourFraming"];
    strip.hidden = resume.hidden = false;
    caption.hidden = true;
  }
  function choose(tour: boolean): void {
    card.hidden = true;
    if (tour) start();
    else state("exploring");
  }
  // The card waits for the city to play with nothing left loading: no loading line, no map tile on its way.
  const waiting = offered ? 0 : window.setInterval(() => {
    if (raw === undefined || document.querySelector(".load-progress") || (pane.dataset["mapTilesPending"] ?? "0") !== "0") return;
    clearInterval(waiting);
    offered = true;
    ui.cityTourOffer = false;
    card.hidden = false;
    state("offer");
  }, 400);
  signal.addEventListener("abort", () => clearInterval(waiting), { once: true });
  play.addEventListener("click", () => choose(true), { signal });
  explore.addEventListener("click", () => choose(false), { signal });
  resume.addEventListener("click", start, { signal });
  const ours = (target: EventTarget | null): boolean => target instanceof Node && (card.contains(target) || strip.contains(target));
  const interrupt = (event: Event): void => { if (active && !ours(event.target)) stop(); };
  for (const name of INPUTS) window.addEventListener(name, interrupt, { capture: true, passive: true, signal });
  window.addEventListener("noopolis-mind-voice", (event) => {
    const agent = event instanceof CustomEvent && typeof event.detail?.agent === "string" ? event.detail.agent : undefined;
    if (agent) spoke.set(agent, performance.now());
  }, { signal });
  signal.addEventListener("abort", () => { active = false; clearInterval(timer); card.remove(); strip.remove(); delete pane.dataset["tour"]; delete pane.dataset["tourChapter"]; delete pane.dataset["tourSubject"]; delete pane.dataset["tourFraming"]; }, { once: true });

  return {
    frame(next) {
      raw = next;
      if (ui.cityTourPlaying && !active) start();
    },
    stop,
    get active() { return active; },
  };
}
