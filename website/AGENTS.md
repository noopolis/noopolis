# Noopolis website

Static Astro site with Starlight. `/` mounts the builder, `/docs` holds the
documentation and `/blog` the posts.

## Structure

- `scripts/builder-assets.mjs` reads the builder build and copies it beside the output.
- `src/components/BuilderIsland.astro` renders the builder's mount points and assets.
- `src/content/docs/docs/` holds the docs. `src/content/blog/` holds the posts.
- `src/pages/` holds the root page and the blog routes.

## Rules

- Build the builder first: `npm run build` at the root does both.
- Keep the output static. No server adapter, no runtime API.
- Content and page folders hold no AGENTS.md: Astro reads every Markdown file there.
- `cookie` is pinned so the prerenderer resolves Astro's version, not the one the builder's MCP SDK hoists.
