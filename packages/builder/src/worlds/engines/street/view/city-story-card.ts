// The tour's story card: a floating card at the bottom of the world that reads like a story. Each chapter adds its
// title (who or what the camera follows) and its narration as the camera lands; earlier chapters scroll up and fade.
// Under the newest one a single line says what happens now, as it happens. The head shows the chapter count and the
// Stop button; stopped, the card folds to a Resume button, and at the end it offers the tour again.

export interface StoryChapterBlock {
  /** Swaps the narration for a better one (the storyteller's late reply), fading the new text in. */
  swap(text: string): void;
}

export interface StoryCard {
  readonly stop: HTMLButtonElement; readonly resume: HTMLButtonElement;
  readonly replay: HTMLButtonElement; readonly explore: HTMLButtonElement;
  /** Shows the card while the tour plays; `line` is what it says before the first chapter lands. */
  playing(line?: string): void;
  /** Adds a landed chapter: its number of `total`, its title and narration; older ones scroll up. */
  chapter(index: number, total: number, title: string, text: string, source: string): StoryChapterBlock;
  /** What happens now in the newest chapter; empty hides the line. */
  now(text: string): void;
  /** Folds to the Resume button. */
  paused(): void;
  /** The closing words, with the choice to watch again or explore. */
  ended(text: string): void;
  /** Clears the story for a new tour. */
  reset(): void;
  hide(): void;
  remove(): void;
  /** How far up from the bottom of `pane` the card reaches, in pixels; 0 while it is hidden. */
  covers(): number;
}

// Chapters kept on the card: enough to scroll back a little, never a long page.
const KEPT = 4;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

export interface OfferCard {
  readonly card: HTMLDivElement;
  readonly play: HTMLButtonElement;
  readonly explore: HTMLButtonElement;
  readonly help: HTMLButtonElement;
}

/** The optional opening choice card for a real city or Metropolis: tour, explore, or add an agent or org. */
export function offerCard(pane: HTMLElement, title: string): OfferCard {
  const card = el("div", "city-story-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Explore " + title);
  const play = el("button", "city-story-play", "Take a tour");
  const explore = el("button", "city-story-explore", "Explore by myself");
  const help = el("button", "city-story-help", "Help me add an agent or org");
  help.dataset["action"] = "shelf";
  for (const button of [play, explore, help]) button.type = "button";
  const choices = el("div", "city-story-choices");
  choices.append(play, explore, help);
  card.append(
    el("strong", "city-story-title", title + " is live"),
    el("p", "city-story-text", "Take a tour, look around on your own, or get help adding an agent or organization."),
    choices,
  );
  card.hidden = true;
  pane.append(card);
  return { card, play, explore, help };
}

export function storyCard(pane: HTMLElement): StoryCard {
  const root = el("section", "city-story"), head = el("div", "city-story-head"), step = el("span", "city-story-step");
  const dots = el("span", "city-story-dots"), name = el("strong", "city-story-name"), scroll = el("div", "city-story-scroll");
  const live = el("p", "city-story-now"), end = el("div", "city-story-end");
  const stop = el("button", "city-story-stop", "Stop tour"), resume = el("button", "city-story-resume", "Resume tour");
  const replay = el("button", "city-story-replay", "Watch again"), explore = el("button", "city-story-close", "Explore by myself");
  for (const button of [stop, resume, replay, explore]) button.type = "button";
  root.setAttribute("aria-label", "City tour");
  scroll.setAttribute("aria-live", "polite");
  dots.setAttribute("aria-hidden", "true");
  const label = el("div", "city-story-label");
  label.append(step, name);
  head.append(label, dots, stop);
  end.append(replay, explore);
  root.append(head, scroll, live, end);
  root.hidden = resume.hidden = end.hidden = live.hidden = true;
  pane.append(root, resume);
  const blocks: HTMLElement[] = [], marks: HTMLElement[] = [];
  const motion = (): ScrollBehavior => (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
  const toEnd = (): void => scroll.scrollTo?.({ top: scroll.scrollHeight, behavior: motion() });

  function add(block: HTMLElement): void {
    scroll.append(block);
    blocks.push(block);
    while (blocks.length > KEPT) blocks.shift()?.remove();
    toEnd();
  }
  function progress(index: number, total: number): void {
    step.textContent = "Chapter " + index + " of " + total;
    while (marks.length < total) { const dot = el("i", "city-story-dot"); marks.push(dot); dots.append(dot); }
    marks.forEach((dot, i) => { dot.dataset["state"] = i < index - 1 ? "done" : i === index - 1 ? "now" : "next"; });
  }
  return {
    stop, resume, replay, explore,
    playing(line) {
      root.hidden = stop.hidden = false;
      resume.hidden = end.hidden = true;
      root.dataset["state"] = "playing";
      if (!blocks.length && line) { name.textContent = "City tour"; this.now(line); }
    },
    chapter(index, total, title, text, source) {
      progress(index, total);
      name.textContent = title;
      const block = el("article", "city-story-block"), heading = el("h3", "city-story-chapter", title);
      let line = el("p", "city-story-line", text);
      block.dataset["source"] = source;
      block.append(heading, line);
      live.hidden = true;
      live.textContent = "";
      add(block);
      return {
        swap(next) {
          if (next === line.textContent) return;
          const fresh = el("p", "city-story-line", next);
          fresh.dataset["swapped"] = "";
          line.replaceWith?.(fresh);
          line = fresh;
          block.dataset["source"] = "model";
          toEnd();
        },
      };
    },
    now(text) {
      live.hidden = !text;
      if (text && live.textContent !== text) live.textContent = text;
    },
    paused() {
      root.hidden = true;
      resume.hidden = false;
    },
    ended(text) {
      root.hidden = end.hidden = false;
      stop.hidden = resume.hidden = live.hidden = true;
      root.dataset["state"] = "ended";
      name.textContent = "The end";
      step.textContent = "Tour complete";
      for (const dot of marks) dot.dataset["state"] = "done";
      const block = el("article", "city-story-block");
      block.append(el("p", "city-story-line", text));
      add(block);
    },
    reset() {
      for (const block of blocks.splice(0)) block.remove();
      name.textContent = step.textContent = "";
      live.hidden = true;
    },
    hide() { root.hidden = resume.hidden = true; },
    remove() { root.remove(); resume.remove(); },
    covers() {
      if (root.hidden || !root.getBoundingClientRect) return 0;
      return Math.max(0, pane.getBoundingClientRect().bottom - root.getBoundingClientRect().top);
    },
  };
}
