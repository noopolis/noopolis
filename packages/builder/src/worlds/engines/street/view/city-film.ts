// A real city's tour as a short film: the shot list of city-film-plan.ts played over the live city. A shot that plays at
// a minute of the day the clock is not at (the golden opening, the story later that evening) waits behind a title card
// while the clock jumps ahead to it. Each shot then frames its subject (the
// film's own aerial camera, the follow camera at street level or through a window), shows its caption on the story
// card, and posts the family's message for it in the chat card, written by the browser's small model when it is ready
// and in time, else the authored line. A shot lasts its planned time, held up to its cap for the story moment it waits
// for; the clock's pace bends so those moments fall where the film needs them. A cut dips through black and waits there
// for the new view's map tiles, so no half-built city shows.
import { normalizeLiveFrame, type LiveAgent } from "../../../core/index.ts";
import { requestInteriorKit } from "../../../shared/three/index.ts";
import type { ShotMode } from "../layout/street-shot.ts";
import type { AerialPose, Drift, FilmCamera } from "./city-film-camera.ts";
import type { FilmChat, FilmBubble } from "./city-film-chat.ts";
import { writeMessage, type FilmWriter } from "./city-film-messages.ts";
import { filmPace, type FilmCue, type FilmShot } from "./city-film-plan.ts";
import type { FilmStory } from "./city-film-story.ts";
import type { StoryCard } from "./city-story-card.ts";
import type { Narration } from "./city-story-voice.ts";
import { frameMinute } from "./city-tour-cast.ts";
import type { FollowEntry } from "./street-view-types.ts";

export interface CityFilmDeps {
  pane: HTMLElement;
  city: string;
  story: FilmStory;
  shots: readonly FilmShot[];
  card: StoryCard;
  chat: FilmChat;
  camera: FilmCamera;
  /** The poses the aerial shots take: over the whole city (`high` for the closing rise), and onto a place. */
  overview(high: boolean): AerialPose;
  placePose(id: string, close: boolean): AerialPose | undefined;
  /** A tram or train near a place for the transit beat. */
  transit(near: string): FollowEntry | undefined;
  follow: { follow(entry: FollowEntry): void; stop(): void };
  /** Asks the street camera for a shot; `cut` skips the glide. */
  shot(mode: ShotMode, cut: boolean): void;
  /** Sets the tilt the follow's eye in the sky frames with. */
  tilt(tilt: number): void;
  tilesPending(): number;
  writer?: FilmWriter | undefined;
  pace(speed: number | null): void;
  /** Jumps the live clock ahead to a minute of the day. */
  seek(minute: number): void;
  ended(): void;
  signal: AbortSignal;
}
export interface CityFilm { play(): void; stop(): void; frame(raw: unknown): void; viewerShot(): void; readonly playing: boolean }

const STEP_MS = 100, DIP_MS = 320, SETTLE_MS = 1600, SEEK_WAIT_MS = 45000;
// A cut shows its view once the view draws this many frames in a row within this budget: the first frames of a new view
// build what it shows for the first time (map tiles, close bodies, an opened floor), and those stay behind the veil.
const CALM_FRAMES = 3, CALM_FRAME_MS = 20;
// When a message's bubble shows it is being typed, and how long it waits for the model's words before the authored ones.
const TYPING_S = 1, MODEL_WAIT_S = 4.5;
// How long the opening card waits for the browser model to load: a model in the browser's cache loads well within it.
const MODEL_HOLD_MS = 10000;
// The clock's pace while it jumps (its last steps land near the minute asked for), before the story and after the
// family meets, and how far a new pace must differ from the last to be asked for.
const JUMP = 1, CALM = 6, PACE_STEP = 1.25, PACE_EVERY_MS = 1500;
// The minutes still asked of the clock when the leaver is late, so it keeps moving until they set out.
const LATE = 3;
const SLOW_DRIFT: Drift = { yaw: .02, zoom: .99 }, OPEN_DRIFT: Drift = { yaw: .03, zoom: .985 };

function el(className: string, text = ""): HTMLDivElement {
  const node = document.createElement("div");
  node.className = className;
  node.textContent = text;
  return node;
}
const clockText = (minute: number): string => Math.floor(minute / 60) % 24 + ":" + String(Math.floor(minute % 60)).padStart(2, "0");

export function cityFilm(d: CityFilmDeps): CityFilm {
  const { pane, story, shots, card, chat, camera, signal } = d;
  const veil = el("city-film-veil"), title = el("city-film-title");
  veil.setAttribute("aria-hidden", "true");
  title.setAttribute("aria-live", "polite");
  veil.hidden = title.hidden = true;
  pane.append(veil, title);
  let raw: unknown, agents: LiveAgent[] = [], seen: unknown;
  let playing = false, index = -1, began = 0, timer = 0, waitFrom = 0, cutting = false, jumping = false;
  // Whether the shot on screen looks in through a window, so its cut waits for the floor to open.
  let inside = false;
  let left = false, arrived = false, paced = 0, pacedAt = 0, bubble: FilmBubble | null = null, filled = false;
  // Each shot's message, and the shots whose message the model was asked for (else only the authored line).
  const asked = new Map<string, Narration>(), live = new Map<string, number>();
  // Asks for a shot's message, or asks again once the model is ready if it was not when first asked.
  const ask = (s: FilmShot): void => {
    if (!s.message || live.has(s.id) || (asked.has(s.id) && !d.writer?.ready())) return;
    asked.get(s.id)?.cancel();
    const model = d.writer?.ready() ? d.writer.tell : undefined;
    if (model) live.set(s.id, performance.now());
    asked.set(s.id, writeMessage(s.message, model));
  };
  const agent = (id: string): LiveAgent | undefined => {
    if (raw !== seen) { seen = raw; agents = normalizeLiveFrame(raw)?.agents ?? []; }
    return agents.find(a => a.id === id);
  };
  const leaver = (): LiveAgent | undefined => agent(story.leaver.id);
  function cue(name: FilmCue | undefined): boolean {
    if (name === "leaves") return left;
    if (name === "arrives") return arrived;
    return true;
  }
  function watch(): void {
    const a = leaver();
    if (!a) return;
    if (a.moving) left = true;
    if (left && !a.moving && a.place === story.meet.id) arrived = true;
  }
  // The pace that brings the next story moment where the film wants it: the leaver setting out as the look in at home
  // ends, and arriving as the descent on the meeting place begins.
  function steer(): void {
    const minute = frameMinute(raw);
    if (minute === undefined) return;
    const ahead = (id: string): number => {
      const at = shots.findIndex(s => s.id === id);
      if (at < 0 || at < index) return 0;
      const rest = shots.slice(index, at).reduce((sum, s) => sum + s.min, 0);
      return Math.max(1, rest - (performance.now() - began) / 1000);
    };
    let want = CALM;
    // Golden hour plays at its own pace until the clock jumps on to the story.
    if (shots.slice(index + 1).some(s => s.at)) want = CALM;
    else if (!left) want = filmPace(Math.max(LATE, story.depart + 2 - minute), ahead("leave"), 4, 60);
    else if (!arrived) {
      const a = leaver(), p = a?.progress ?? 0, gone = minute - (a?.departedAt !== undefined && a.departedAt < 1440 ? a.departedAt : minute - 1);
      const rest = p > .05 ? Math.max(.3, gone * (1 - p) / p) : story.minutes;
      want = filmPace(rest, ahead("arrive") + 3, 2, 40);
    }
    const now = performance.now();
    if (paced && Math.max(want / paced, paced / want) < PACE_STEP) return;
    if (now - pacedAt < PACE_EVERY_MS && paced) return;
    paced = want;
    pacedAt = now;
    d.pace(Math.round(want));
    pane.dataset["tourPace"] = String(Math.round(want));
  }
  // Frames a shot's subject, at once behind the veil or flying on from the last shot.
  function frame(shot: FilmShot, cut: boolean): void {
    inside = false;
    const fly = (pose: AerialPose | undefined, ms: number, drift: Drift): void => {
      if (!pose) return;
      d.follow.stop();
      d.shot("sky", cut);
      if (cut) camera.cut(pose, drift);
      else camera.fly(pose, ms, drift);
    };
    const { subject } = shot;
    if (shot.kind === "aerial" && subject.type === "city") return fly(d.overview(false), 3200, OPEN_DRIFT);
    if (shot.kind === "rise") return fly(d.overview(true), shot.max * 900, SLOW_DRIFT);
    if (subject.type === "transit") {
      const entry = d.transit(subject.near);
      if (!entry) return fly(d.placePose(subject.near, false), 0, SLOW_DRIFT);
      camera.stop();
      d.shot("sky", cut);
      d.tilt(.62);
      return d.follow.follow({ ...entry, span: 2.6 });
    }
    if (subject.type === "person") {
      camera.stop();
      d.follow.follow({ id: subject.id, name: story.leaver.name, type: "agent" });
      return d.shot(shot.kind === "street" ? "street" : "shoulder", cut);
    }
    if (subject.type !== "place") return;
    if (shot.kind === "descent") return fly(d.placePose(subject.id, false), shot.min * 850, SLOW_DRIFT);
    // Through the window: the follow opens the floor its person stands on, framed wide enough for the room.
    const person = subject.person ? agent(subject.person) : undefined;
    if (!person || person.moving || person.place !== subject.id) return fly(d.placePose(subject.id, true), cut ? 0 : 2400, SLOW_DRIFT);
    camera.stop();
    inside = true;
    d.shot("sky", cut);
    d.tilt(.72);
    d.follow.follow({ id: person.id, name: person.id, type: "agent", span: 2.2 });
  }
  // Whether the clock is at a minute of the day, or a few minutes past it.
  const near = (minute: number): boolean => {
    const now = frameMinute(raw);
    if (now === undefined) return false;
    const off = ((now - minute + 720) % 1440 + 1440) % 1440 - 720;
    return off >= -1 && off <= 8;
  };
  function begin(next: number): void {
    index = next;
    const shot = shots[index];
    if (!shot) return finish();
    // The opening also waits behind its card while the browser model loads: setting it up on the GPU holds frames back.
    const hold = index === 0 && !!d.writer?.loading();
    if (shot.at && (hold || !near(shot.at.minute))) {
      // Behind the veil, the title card names the time while the clock jumps there. The jump starts once the veil is
      // dark: the page takes the jumped world in at once, which on some GPUs holds frames back for a second or more.
      jumping = cutting = true;
      title.replaceChildren(shot.at.label + ", " + clockText(shot.at.minute));
      if (hold) title.append(el("city-film-title-note", "Loading the small model in your browser…"));
      title.hidden = false;
      title.dataset["state"] = "in";
      shade(true);
      const minute = shot.at.minute, jump = !near(minute);
      waitFrom = performance.now() + DIP_MS;
      window.setTimeout(() => {
        if (!playing || !jumping) return;
        if (jump) d.seek(minute);
        d.pace(paced = JUMP);
      }, DIP_MS);
      return;
    }
    run(shot);
  }
  function run(shot: FilmShot): void {
    began = performance.now();
    bubble = null;
    filled = false;
    pane.dataset["tourShot"] = shot.id;
    card.chapter(index + 1, shots.length, shot.title, shot.caption, "authored");
    // Each message is asked for a shot ahead, so its words are ready when its shot comes.
    for (const s of shots.slice(index, index + 2)) ask(s);
    if (shot.enter === "cut") dip(() => frame(shot, true));
    else frame(shot, false);
  }
  // Fades the veil in or out. The pane says `data-tour-veil="dark"` once it is fully in, so a probe can tell frames the
  // viewer sees from frames behind it.
  function shade(on: boolean): void {
    veil.hidden = false;
    veil.dataset["state"] = on ? "in" : "out";
    pane.dataset["tourVeil"] = on ? "in" : "out";
    if (on) window.setTimeout(() => { if (veil.dataset["state"] === "in") pane.dataset["tourVeil"] = "dark"; }, DIP_MS);
  }
  // Fades to black, changes the view, waits until its tiles are in and it draws smoothly (or a moment at most), and
  // fades back in.
  function dip(change: () => void): void {
    const dark = !veil.hidden && veil.dataset["state"] === "in";
    cutting = true;
    if (!dark) shade(true);
    window.setTimeout(() => {
      if (!playing) return;
      change();
      const start = performance.now();
      let last = 0, calm = 0;
      const clear = (now: number): void => {
        if (!playing) return;
        // A floor opened for the first time loads its furniture and shaders: the calm counts from when it is open.
        calm = last && now - last < CALM_FRAME_MS && (!inside || !!pane.dataset["cutaway"]) ? calm + 1 : 0;
        last = now;
        if ((d.tilesPending() > 0 || calm < CALM_FRAMES) && performance.now() - start < SETTLE_MS) { requestAnimationFrame(clear); return; }
        shade(false);
        cutting = false;
        began = performance.now();
      };
      requestAnimationFrame(clear);
    }, dark ? 0 : DIP_MS);
  }
  function message(shot: FilmShot, elapsed: number): void {
    if (!shot.message || filled) return;
    if (!bubble && elapsed >= TYPING_S) bubble = chat.typing(shot.message.from.first);
    ask(shot);
    const said = asked.get(shot.id);
    // The model's words are waited for a while after they were asked, but the message still lands within its shot.
    const waiting = said?.source !== "model" && live.has(shot.id) && performance.now() - live.get(shot.id)! < MODEL_WAIT_S * 1000 && elapsed < shot.min - 1;
    if (!bubble || !said || waiting || elapsed < TYPING_S + 1.2) return;
    bubble.fill(said.text(), said.source === "model" ? "model" : "authored");
    filled = true;
  }
  function step(): void {
    if (!playing) return;
    watch();
    const shot = shots[index];
    if (!shot) return;
    if (jumping) {
      const waited = performance.now() - waitFrom;
      if (!near(shot.at?.minute ?? 0) && waited < SEEK_WAIT_MS || index === 0 && d.writer?.loading() && waited < MODEL_HOLD_MS) return;
      jumping = false;
      title.dataset["state"] = "out";
      return run(shot);
    }
    if (cutting) return;
    steer();
    const elapsed = (performance.now() - began) / 1000;
    message(shot, elapsed);
    chat.status(d.writer && !d.writer.ready() && d.writer.loading() ? "Loading the small model in your browser…" : "");
    if (elapsed >= shot.max || (elapsed >= shot.min && cue(shot.until))) begin(index + 1);
  }
  function reset(): void {
    clearInterval(timer);
    camera.stop();
    for (const said of asked.values()) said.cancel();
    asked.clear();
    live.clear();
    index = -1;
    cutting = jumping = false;
    veil.hidden = title.hidden = true;
    delete pane.dataset["tourShot"];
    delete pane.dataset["tourVeil"];
    delete pane.dataset["tourPace"];
  }
  function finish(): void {
    playing = false;
    reset();
    d.pace(null);
    d.ended();
  }
  signal.addEventListener("abort", () => { playing = false; reset(); veil.remove(); title.remove(); }, { once: true });
  return {
    play() {
      reset();
      playing = true;
      left = arrived = false;
      paced = 0;
      d.writer?.warm();
      // The furniture models load while the opening flies, not when the first window opens: each file that lands lays
      // the open floor out again, which in a shot is a stall.
      requestInteriorKit();
      chat.open("The " + story.family + " family");
      timer = window.setInterval(step, STEP_MS);
      begin(0);
    },
    stop() {
      if (!playing) return;
      playing = false;
      reset();
      chat.hide();
      d.follow.stop();
      d.pace(null);
    },
    frame(next) { raw = next; },
    // The viewer moved the camera: it stays theirs until the next shot frames its subject again.
    viewerShot() { camera.stop(); },
    get playing() { return playing; },
  };
}
