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
        Head: "./src/components/DocsHead.astro",
        Header: "./src/components/DocsHeader.astro",
        SiteTitle: "./src/components/DocsSiteTitle.astro",
        ThemeProvider: "./src/components/DocsThemeProvider.astro",
        ThemeSelect: "./src/components/EmptyThemeSelect.astro",
        Footer: "./src/components/DocsFooter.astro",
      },
      expressiveCode: {
        themes: ["github-dark"],
        defaultProps: {
          wrap: true,
        },
        styleOverrides: {
          borderRadius: "10px",
          borderColor: "#2d3240",
          codeBackground: "#0f1117",
          frames: {
            editorTabBarBackground: "#171920",
            editorActiveTabBackground: "#1e212a",
            editorActiveTabIndicatorBottomColor: "#88aef8",
            terminalTitlebarBackground: "#171920",
            terminalTitlebarBorderBottomColor: "#2d3240",
            terminalBackground: "#0f1117",
            frameBoxShadowCssValue: "none",
          },
        },
      },
      customCss: ["./src/styles/custom.css"],
      sidebar: [
        {
          label: "Start here",
          items: [
            { label: "Overview", slug: "docs" },
            { label: "Getting started", slug: "docs/getting-started" },
          ],
        },
        {
          label: "Reference",
          items: [
            { label: "CLI", slug: "docs/cli" },
            { label: "Registry", slug: "docs/registry" },
            { label: "Project format", slug: "docs/project-format" },
          ],
        },
        {
          label: "Site",
          items: [
            { label: "Open the builder", link: "/builder/" },
            { label: "Blog", link: "/blog/" },
            { label: "Credits & notices", link: "/notices/" },
          ],
        },
      ],
    }),
  ],
});
