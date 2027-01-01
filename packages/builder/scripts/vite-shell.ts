// Puts the static app shell into the page HTML, so the first paint needs no JavaScript: each built route gets
// its own page's chrome, and the dev server (`pnpm dev`, `pnpm start <folder>`) renders the requested page's.
import { renderToStaticMarkup } from "react-dom/server";
import type { Plugin } from "vite";
import { legacyPages, pagePaths } from "@noopolis/model";
import { shellSkeleton, type PickerCard, type ShellPage } from "../src/app/index.ts";

const app = /<div id="app">[\s\S]*?<!--\/shell--><\/div>|<div id="app"><\/div>/;
const pages: readonly string[] = ["home", "library", "about", "map", "agents"];

/** The page a route name (a path segment or a legacy .html file) opens, as the app's router reads it. */
export function routePage(route: string): ShellPage {
  const name = Object.entries(pagePaths).find(([, path]) => path === route)?.[0] ?? legacyPages[route] ?? "home";
  return (pages.includes(name) ? name : "home") as ShellPage;
}

export function shellMarkup(page: ShellPage, cards?: readonly PickerCard[], opening = false): string {
  return renderToStaticMarkup(shellSkeleton(page, cards, opening));
}

/** The page HTML with the static shell of `page` inside #app. */
export function withShell(html: string, page: ShellPage, cards?: readonly PickerCard[]): string {
  if (!app.test(html)) throw Error("The page has no #app to render the shell into.");
  return html.replace(app, () => '<div id="app">' + shellMarkup(page, cards) + "<!--/shell--></div>");
}

// The page a request opens: the first path segment (canvas/, library/, ...) or the offline file's ?page=.
const requestPage = (url: string): ShellPage => {
  const { pathname, searchParams } = new URL(url, "http://localhost");
  return routePage(searchParams.get("page") ?? pathname.split("/").filter(Boolean)[0] ?? "");
};

export function appShell(): Plugin {
  return {
    name: "noopolis-app-shell",
    transformIndexHtml: {
      order: "pre",
      handler(html, context) {
        const shell = withShell(html, context.server ? requestPage(context.originalUrl ?? context.path) : "home");
        // The dev server injects styles from JavaScript; a stylesheet link styles the shell before any runs.
        return context.server ? shell.replace("</head>", '<link rel="stylesheet" href="/styles/main.css">\n</head>') : shell;
      },
    },
  };
}
