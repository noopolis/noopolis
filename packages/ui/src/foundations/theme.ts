import { drawIcons } from "../icons/index.ts";

// Central theme controller for Dark and Light modes. Persists the user's choice in localStorage
// and stamps data-theme on <html> so colors.css switches every surface atomically.
export const themes = ["dark", "light"] as const;
export type Theme = (typeof themes)[number];

export const THEME_STORAGE_KEY = "noopolis:theme";

const themeColors: Record<Theme, string> = {
  dark: "#121318",
  light: "#f3f2ee",
};

export function isTheme(value: unknown): value is Theme {
  return value === "dark" || value === "light";
}

export function readTheme(): Theme {
  try {
    const saved = globalThis.localStorage?.getItem(THEME_STORAGE_KEY);
    if (isTheme(saved)) return saved;
  } catch {
    // Storage may be unavailable in restricted contexts.
  }
  const attr = globalThis.document?.documentElement.dataset["theme"];
  return isTheme(attr) ? attr : "dark";
}

export function applyTheme(theme: Theme, persist = true): Theme {
  const doc = globalThis.document;
  if (doc) {
    doc.documentElement.dataset["theme"] = theme;
    const meta = doc.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", themeColors[theme]);
    drawIcons(doc);
  }
  if (persist) {
    try {
      globalThis.localStorage?.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write errors in private or sandboxed tabs.
    }
  }
  return theme;
}

export function toggleTheme(): Theme {
  return applyTheme(readTheme() === "dark" ? "light" : "dark");
}
