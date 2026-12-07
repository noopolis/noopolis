# Noopolis website

Static Astro site with Starlight. `/` renders the dark full-screen simulation
landing slideshow, `/builder/` mounts the builder (old root builder deep links
redirect there), `/docs` holds the documentation and `/blog` the posts.

## Structure

- `scripts/builder-assets.ts` is an Astro integration. In development it serves
  the builder build under `/builder/` and redirects legacy root builder paths;
  after a build it copies that build into `dist/builder/` and emits static
  redirect pages for old root builder deep links.
- `src/pages/index.astro`, `src/data/landing-slides.ts`, `src/styles/landing.css`
  and `src/scripts/landing-slideshow.ts` implement the landing slideshow using
  pre-recorded city footage in `public/landing/`.
- `src/pages/builder/index.astro` and `src/components/BuilderIsland.astro` mount
  the builder build as a client-only page. `EmptyThemeSelect.astro` removes
  Starlight's theme picker.
- `src/styles/` holds the Starlight colour overrides. The site is dark only and
  matches the builder canvas.
- `src/content/docs/docs/` holds the docs. `src/content/blog/` holds the posts.
- `src/pages/` holds the root page and the blog routes.

## Rules

- Build the builder first: `pnpm build` at the root builds both.
- Keep the output static. No server adapter, no runtime API.
- Content and page folders hold no AGENTS.md: Astro reads every Markdown file there.
- `astro.config.mjs` stays JavaScript with `// @ts-check`: type-checking it with
  `tsc` pulls in Starlight's uncompiled TypeScript sources, which fail the strict config.
- `cookie` is pinned so the prerenderer resolves Astro's version, not the one
  the builder's MCP SDK brings.
