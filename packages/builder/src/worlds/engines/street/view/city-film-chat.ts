// The family's group chat in a tour film: a small card at the top right of the world where their messages come in, one
// bubble each, with who sent it, a typing mark while it is written, and where its words come from (the browser's model
// or the authored line of the same facts). It changes only when a message comes or changes, never per frame.

export interface FilmChat {
  /** Opens the card for a family's chat, empty. */
  open(title: string): void;
  /** Shows that `from` is typing, then returns the bubble the message fills. */
  typing(from: string): FilmBubble;
  /** Says where the model stands while it loads ("Loading the small model…"); empty hides the line. */
  status(text: string): void;
  hide(): void;
  remove(): void;
}
export interface FilmBubble { fill(text: string, source: "model" | "authored"): void; drop(): void }

// Bubbles kept on the card: the story's few messages, never a long thread.
const KEPT = 4;
export const MODEL_NAME = "Qwen2.5 0.5B";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function filmChat(pane: HTMLElement): FilmChat {
  const root = el("section", "city-film-chat"), head = el("strong", "city-film-chat-title"), list = el("ol", "city-film-chat-list");
  const note = el("p", "city-film-chat-status");
  root.setAttribute("aria-label", "Family chat");
  list.setAttribute("aria-live", "polite");
  root.append(head, list, note);
  root.hidden = note.hidden = true;
  pane.append(root);
  return {
    open(title) {
      head.textContent = title;
      list.replaceChildren();
      root.hidden = false;
    },
    typing(from) {
      const item = el("li", "tour-message"), who = el("span", "tour-message-from", from), body = el("span", "tour-message-text"), source = el("span", "tour-message-source");
      body.append(el("span", "tour-message-typing", "typing"));
      item.dataset["state"] = "typing";
      item.append(who, body, source);
      list.append(item);
      while (list.children.length > KEPT) list.firstElementChild?.remove();
      return {
        fill(text, from) {
          body.textContent = text;
          item.dataset["state"] = "sent";
          item.dataset["source"] = from;
          source.textContent = from === "model" ? "written live by " + MODEL_NAME : "authored";
        },
        drop() { item.remove(); },
      };
    },
    status(text) {
      note.textContent = text;
      note.hidden = !text;
    },
    hide() { root.hidden = true; },
    remove() { root.remove(); },
  };
}
