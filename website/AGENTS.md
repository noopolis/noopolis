# Noopolis website

Static Astro site with Starlight. `/` mounts the builder, `/docs` holds the
documentation and `/blog` the posts.

## Structure

- `scripts/builder-assets.ts` is an Astro integration. In development it serves
  the builder build; after a build it copies that build beside the Astro output
  without replacing Astro's root page.
- `src/components/BuilderIsland.astro` mounts the builder build as a client-only
  page. `EmptyThemeSelect.astro` removes Starlight's theme picker.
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
