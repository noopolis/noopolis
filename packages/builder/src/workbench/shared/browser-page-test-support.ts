// For tests: one document of a browser with its address, history and storage. Loading another document is only written down.
import { vi } from "vitest";

export class PageLink extends EventTarget {
  readonly href: string;
  constructor(href: string) { super(); this.href = href; }
  closest(selector: string): PageLink | null { return selector === "a[data-app-link]" ? this : null; }
  /** Clicks it; whether the browser is left to follow it. */
  click(keys: { metaKey?: boolean } = {}): boolean { return this.dispatchEvent(Object.assign(new Event("click", { cancelable: true }), { button: 0, ...keys })); }
}

interface Entry { url: string; state: unknown }
let open: { entries: Entry[]; at: number; refuses: boolean };
const put = (index: number, state: unknown, url: string): void => {
  if (open.refuses) throw new DOMException("not for this file", "SecurityError");
  open.entries[index] = { state, url: new URL(url, open.entries[open.at]!.url).href }; open.at = index;
};
/** One for every page: the router puts its own news into it once. */
const history = {
  get state() { return open.entries[open.at]!.state; },
  pushState(state: unknown, _: string, url: string): void { open.entries.length = open.at + 1; put(open.at + 1, state, url); },
  replaceState(state: unknown, _: string, url: string): void { put(open.at, state, url); },
};

/** Import what is tested after this: the router looks at the history once. `refuses`: the browser lets nobody change it. */
export function openPage(address: string, refuses = false) {
  const events = new EventTarget(), loads: string[] = [], stored = new Map<string, string>();
  const page = open = { entries: [{ url: address, state: null as unknown }], at: 0, refuses };
  const here = (): URL => new URL(page.entries[page.at]!.url);
  const go = (by: number): void => { if (page.entries[page.at + by]) { page.at += by; events.dispatchEvent(new Event("popstate")); } };
  const getItem = vi.fn((key: string) => stored.get(key) ?? null);
  const storage = { getItem, setItem: (key: string, value: string) => { stored.set(key, value); }, removeItem: (key: string) => { stored.delete(key); } };
  const globals = {
    window: events, history, document: { title: "" }, Element: PageLink, localStorage: storage, sessionStorage: storage,
    dispatchEvent: (event: Event) => events.dispatchEvent(event),
    location: { get href() { return here().href; }, get protocol() { return here().protocol; }, get host() { return here().host; }, get pathname() { return here().pathname; },
      get search() { return here().search; }, get hash() { return here().hash; },
      assign: (url: string) => { loads.push("assign " + url); }, replace: (url: string) => { loads.push("replace " + url); } } };
  for (const [name, value] of Object.entries(globals)) vi.stubGlobal(name, value);
  return { loads, getItem, back: () => { go(-1); }, forward: () => { go(1); }, addresses: () => page.entries.map(({ url }) => url), address: () => here().href };
}
