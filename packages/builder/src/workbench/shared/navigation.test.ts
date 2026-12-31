// Opening a page of the app keeps the document that is open, in the offline file too: a new one may not know the project.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openPage, PageLink } from "./browser-page-test-support.ts";

const FILE = "file:///app/offline.html", CHOOSER = FILE + "?start=presets", PROJECT = FILE + "?page=canvas&project=town#berlin";
const SITE = "https://noopolis.example/build/", MAP = SITE + "canvas?project=town#berlin";
afterEach(() => { vi.unstubAllGlobals(); });

/** The page with its links bound, and what it was told to show. */
async function bound(address: string, href: string, refuses = false) {
  const page = openPage(address, refuses), { bindNavigation, openUrl } = await import("./navigation.ts"), link = new PageLink(href), shown: string[] = [];
  bindNavigation(link as EventTarget as HTMLElement, (next) => { shown.push(next); });
  return { ...page, link, shown, openUrl };
}

describe("the offline file", () => {
  it.each([["another query and hash", PROJECT], ["another hash", CHOOSER + "#saved-projects"]])("opens %s in the document that is open", async (_, target) => {
    const { openUrl, loads, addresses, shown } = await bound(CHOOSER, target); openUrl(target);
    expect(loads).toEqual([]); expect(addresses()).toEqual([CHOOSER, target]); expect(shown).toHaveLength(1);
  });

  it("takes the place of the address where it is asked to", async () => {
    const { openUrl, loads, addresses } = await bound(CHOOSER, PROJECT); openUrl(PROJECT, true);
    expect(loads).toEqual([]); expect(addresses()).toEqual([PROJECT]);
  });

  it("loads the document where the browser refuses the history", async () => {
    const { openUrl, loads, link } = await bound(CHOOSER, PROJECT, true); openUrl(PROJECT); openUrl(PROJECT, true);
    expect(link.click()).toBe(false); expect(loads).toEqual(["assign " + PROJECT, "replace " + PROJECT, "assign " + PROJECT]);
  });

  it.each(["file:///app/other.html?page=canvas", "file://server/app/offline.html?page=canvas"])("loads another file: %s", async (target) => {
    const { openUrl, loads, addresses, link } = await bound(CHOOSER, target); openUrl(target);
    expect(loads).toEqual(["assign " + target]); expect(addresses()).toEqual([CHOOSER]); expect(link.click(), "the browser follows its link").toBe(true);
  });

  it("follows a link the same way, and goes back and forward to what was shown", async () => {
    const { link, loads, shown, back, forward, address } = await bound(CHOOSER, PROJECT);
    expect(link.click({ metaKey: true }), "a new tab is left to the browser").toBe(true); expect(shown).toEqual([]);
    expect(link.click()).toBe(false); expect(loads).toEqual([]); expect(address()).toBe(PROJECT);
    back(); expect(address()).toBe(CHOOSER); forward(); expect(address()).toBe(PROJECT); expect(shown).toEqual(["map", "home", "map"]); expect(loads).toEqual([]);
  });
});

it("changes nothing over HTTP: every page of the site opens by the history, never by a load", async () => {
  const { openUrl, loads, addresses, link, shown, back, address } = await bound(SITE, MAP);
  openUrl(SITE + "agents?project=town"); expect(link.click()).toBe(false); openUrl(MAP); openUrl(MAP + "-2", true);
  expect(addresses()).toEqual([SITE, SITE + "agents?project=town", MAP + "-2"]); back(); expect(address()).toBe(SITE + "agents?project=town");
  expect(shown).toEqual(["agents", "map", "agents"]); expect(loads).toEqual([]);
});

it("marks a page link of the offline file for this, and leaves one of the site to the router", async () => {
  openPage(CHOOSER); const { AppLink } = await import("./AppLink.tsx"), html = (href: string): string => renderToStaticMarkup(createElement(AppLink, { href }, "Agents"));
  expect(html(FILE + "?page=agents")).toBe(`<a data-app-link="true" href="${FILE}?page=agents">Agents</a>`);
  openPage(SITE); expect(html(SITE + "agents")).toBe('<a href="/build/agents">Agents</a>');
});
