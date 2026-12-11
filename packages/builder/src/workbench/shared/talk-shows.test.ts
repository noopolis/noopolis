import { afterEach, describe, expect, it, vi } from "vitest";
import { setTalkShows, talkShows } from "./talk-shows.ts";

const store = new Map<string, string>();
const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } };

describe("where talk shows", () => {
  afterEach(() => { vi.unstubAllGlobals(); store.clear(); });

  it("is both until chosen, and remembers each project's choice in this browser", () => {
    vi.stubGlobal("localStorage", storage);
    expect(talkShows("newsroom")).toBe("both");
    setTalkShows("newsroom", "chat");
    expect(talkShows("newsroom")).toBe("chat");
    expect(talkShows("cafe")).toBe("both");
    expect(store.get("noopolis.talk-shows.newsroom")).toBe("chat");
  });

  it("reads a choice saved on an earlier visit, and ignores one it does not know", () => {
    vi.stubGlobal("localStorage", storage);
    store.set("noopolis.talk-shows.tower", "bubbles");
    store.set("noopolis.talk-shows.broken", "everywhere");
    expect(talkShows("tower")).toBe("bubbles");
    expect(talkShows("broken")).toBe("both");
  });
});
