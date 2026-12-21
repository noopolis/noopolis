// What agents say, paced for reading: lines from the mind run (narrator voices and LLM speech) wait their turn in the
// order they were said, stay up as long as their length takes to read, then fade. One page-wide queue, fed by the
// `noopolis-mind-voice` event (with `note`, a world note such as heading home for quiet hours), so a world mount never owns it and the timeline's replay feeds the same one.

/** A line on screen, or fading out of it. */
export interface ShownLine {
  id: number;
  agent: string;
  text: string;
  /** Wall-clock milliseconds it went up. */
  since: number;
  /** Wall-clock milliseconds it starts to fade. */
  until: number;
  leaving: boolean;
  /** A note the world puts over the agent (heading home for quiet hours, a sale at a till), not something said. */
  note?: true;
}

interface Waiting { id: number; agent: string; text: string; at: number; note?: true }

/** Reading time: about 15 characters a second on top of a glance, never too short to catch nor long enough to linger. */
export const readMs = (text: string): number => Math.max(3500, Math.min(12000, 1600 + text.length * 65));
// A speaker's bubble comes up once their figure is drawn this many pixels tall, near enough that the line reads as
// theirs, and goes when it shrinks below the lower mark, so a camera resting near the edge does not make it flicker.
// Farther out, talk lives only in the chat.
const NEAR_PX = 12, FAR_PX = 9;
/** Whether a speaker drawn `px` tall is near enough for their bubble; `shown` keeps one already up a little longer. */
export const nearEnough = (px: number, shown: boolean): boolean => px >= (shown ? FAR_PX : NEAR_PX);
/** How long a line takes to fade once read. */
export const FADE_MS = 450;
// Lines said in a burst go up one after another, so a conversation reads in order.
const GAP_MS = 800;
// Behind a backlog, a speaker's newer line may cut the one before short once that has been up this long.
const MIN_UP_MS = 2400;
const BACKLOG = 4;
// A line still waiting this long after it was said is no longer worth showing.
const STALE_MS = 30000;
const KEPT_WAITING = 24;

export interface SpeechQueue {
  /** Queues a line; `instant` puts it up at once (a replay seek showing what was being said); `note` marks a world note. */
  say(agent: string, text: string, now: number, instant?: boolean, note?: boolean): void;
  /** Drops every line, shown or waiting. */
  clear(): void;
  /** The lines up at `now`, oldest first, including those still fading. */
  shown(now: number): readonly ShownLine[];
  /** Whether anything is up or waiting. */
  busy(): boolean;
}

export function createSpeechQueue(): SpeechQueue {
  let next = 1, lastUp = -Infinity;
  let waiting: Waiting[] = [];
  let up: ShownLine[] = [];

  const put = (line: Waiting, now: number): void => {
    // The speaker's line before this one gives way: it fades as the new one goes up.
    for (const old of up) if (old.agent === line.agent && old.until > now) old.until = now;
    up.push({ id: line.id, agent: line.agent, text: line.text, since: now, until: now + readMs(line.text), leaving: false, ...(line.note && { note: true }) });
    lastUp = now;
  };

  const release = (now: number): void => {
    waiting = waiting.filter((line) => now - line.at < STALE_MS);
    // A longer backlog shortens the gap so the queue catches up instead of falling further behind.
    const backlog = waiting.length > BACKLOG;
    const gap = backlog ? GAP_MS / 3 : GAP_MS;
    while (waiting.length && now - lastUp >= gap) {
      const head = waiting[0]!;
      const current = up.find((line) => line.agent === head.agent && line.until > now);
      // First in, first up: the head waits for its speaker's current line to be read (only glanced at behind a
      // backlog), and holds the rest behind it.
      if (current && now < (backlog ? current.since + MIN_UP_MS : current.until)) break;
      waiting.shift();
      put(head, now);
    }
  };

  return {
    say(agent, text, now, instant = false, note = false) {
      const line: Waiting = { id: next++, agent, text: text.trim(), at: now, ...(note && { note: true }) };
      if (!line.text) return;
      if (instant) put(line, now);
      else {
        waiting.push(line);
        if (waiting.length > KEPT_WAITING) waiting.splice(0, waiting.length - KEPT_WAITING);
      }
    },
    clear() {
      waiting = [];
      up = [];
      lastUp = -Infinity;
    },
    shown(now) {
      release(now);
      up = up.filter((line) => now < line.until + FADE_MS);
      for (const line of up) line.leaving = now >= line.until;
      return up;
    },
    busy: () => up.length > 0 || waiting.length > 0,
  };
}

const page = createSpeechQueue();
const clock = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

// One page-wide listener, added when the module loads. `instant` lines come from a replay seek; `reset` clears the
// queue before a replay shows another moment, or when it goes back to live.
if (typeof window !== "undefined") {
  window.addEventListener("noopolis-mind-voice", (event: Event) => {
    const detail = (event as CustomEvent<{ agent?: string; text?: string; instant?: boolean; note?: boolean }>).detail;
    if (detail.agent && detail.text) page.say(detail.agent, detail.text, clock(), detail.instant === true, detail.note === true);
  });
  window.addEventListener("noopolis-mind-voice-reset", () => page.clear());
}

/** The lines up on the page now. */
export const shownLines = (now = clock()): readonly ShownLine[] => page.shown(now);
/** Whether any line is up or waiting its turn. */
export const hasSpeech = (): boolean => page.busy();
/** Whether talk shows in bubbles over the world: not while a place's chat window is open (the pane's `data-chat-open`
 * names the place), since its every line reads there and the world only marks who speaks. */
export const bubblesShown = (chatOpen: string | undefined): boolean => !chatOpen;

/** One line per speaker, their newest: a speaker who goes on drops the line before at once rather than stacking a
 * second bubble over the first. Keeps the order the lines went up in. */
export function onePerSpeaker(lines: readonly ShownLine[]): ShownLine[] {
  const newest = new Map<string, ShownLine>();
  for (const line of lines) {
    const kept = newest.get(line.agent);
    if (!kept || line.since >= kept.since) newest.set(line.agent, line);
  }
  return lines.filter((line) => newest.get(line.agent) === line);
}
