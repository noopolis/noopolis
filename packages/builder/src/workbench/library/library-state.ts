// The Library's own state: search query, chosen source and the tab the page first opened on. The browsing shell
// holds it on every page, so the Library keeps it and the shell's sidebar between visits, and the page code that
// reads it (Library.tsx) loads only when the Library opens.
import { knownSkin } from "@noopolis/model";
import * as React from "react";
import { useSearch } from "wouter/use-browser-location";
import { libraryTabForUrl } from "../shared/index.ts";

export const librarySourceKey = "noopolis.library.source.v1";

export interface LibraryState {
  params: URLSearchParams;
  initialTab: string;
  query: string;
  setQuery: (query: string) => void;
  chosen: string;
  setChosen: (source: string) => void;
}

export function useLibraryState(): LibraryState {
  const params = new URLSearchParams(useSearch());
  const [initialTab] = React.useState(() => {
    if (knownSkin(params.get("skin"))) return "skins";
    try { return libraryTabForUrl(new URL(location.href)) || "societies"; } catch { return "societies"; }
  });
  const [query, setQuery] = React.useState("");
  const [chosen, setChosen] = React.useState(() => {
    try { return sessionStorage.getItem(librarySourceKey) || "official"; } catch { return "official"; }
  });
  return { params, initialTab, query, setQuery, chosen, setChosen };
}
