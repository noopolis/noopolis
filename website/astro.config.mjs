// @ts-check
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
import { builderAssets } from "./scripts/builder-assets.mjs";

// Fully static: no server adapter. The builder runs in the browser at /.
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
        { label: "Open the builder", link: "/" },
      ],
    }),
  ],
});
