// @ts-check
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
import { builderAssets } from "./scripts/builder-assets.ts";

// Fully static: no server adapter. The landing page lives at / and the builder runs in the browser at /builder/.
export default defineConfig({
  output: "static",
  integrations: [
    builderAssets(),
    starlight({
      title: "Noopolis",
      description: "Build societies of agents in the browser and export them as Spawnfile and Simfile projects.",
      components: {
        ThemeSelect: "./src/components/EmptyThemeSelect.astro",
      },
      customCss: ["./src/styles/custom.css"],
      sidebar: [
        {
          label: "Docs",
          items: [
            { label: "Overview", slug: "docs" },
            { label: "Getting started", slug: "docs/getting-started" },
            { label: "CLI", slug: "docs/cli" },
            { label: "Registry", slug: "docs/registry" },
            { label: "Project format", slug: "docs/project-format" },
          ],
        },
        { label: "Blog", link: "/blog/" },
        { label: "Credits & notices", link: "/notices/" },
        { label: "Open the builder", link: "/builder/" },
      ],
    }),
  ],
});
