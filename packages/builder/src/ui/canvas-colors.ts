// Colours that a 2D canvas paints, where CSS custom properties do not reach. They follow colors.css.

/** The world's layout preview: soft light over the stage's own gradient, the ground faintest, roofs brightest. */
export const layoutPreviewTones = {
  ground: "rgb(255 255 255 / 0.03)", footprint: "rgb(255 255 255 / 0.05)", mass: "rgb(255 255 255 / 0.07)", roof: "rgb(255 255 255 / 0.1)",
} as const;

export interface MinimapPalette {
  bg: string;
  land: string;
  outline: string;
  water: string;
  waterStroke: string;
  districts: readonly [string, string, string, string];
  districtStroke: string;
  street: string;
  mainStreet: string;
  viewFill: string;
  viewStroke: string;
  agentHalo: string;
  agentDot: string;
  agentRing: string;
}

/** City minimap canvas colours in dark and light themes, paired with colors.css semantic roles. */
export const minimapTones: Readonly<Record<"dark" | "light", MinimapPalette>> = {
  dark: {
    bg: "#161921",
    land: "#252d2b",
    outline: "rgb(174 182 200 / 0.48)",
    water: "#264857",
    waterStroke: "rgb(118 169 169 / 0.38)",
    districts: [
      "rgb(141 168 235 / 0.24)",
      "rgb(114 229 204 / 0.20)",
      "rgb(245 201 101 / 0.20)",
      "rgb(238 140 128 / 0.20)",
    ],
    districtStroke: "rgb(203 210 224 / 0.34)",
    street: "rgb(173 179 194 / 0.24)",
    mainStreet: "rgb(236 240 246 / 0.62)",
    viewFill: "rgb(136 174 248 / 0.18)",
    viewStroke: "#88aef8",
    agentHalo: "rgb(96 235 214 / 0.34)",
    agentDot: "#60ebd6",
    agentRing: "#121318",
  },
  light: {
    bg: "#eceae4",
    land: "#dadcd4",
    outline: "rgb(73 78 92 / 0.45)",
    water: "#7da9b8",
    waterStroke: "rgb(48 89 103 / 0.35)",
    districts: [
      "rgb(43 84 189 / 0.16)",
      "rgb(0 115 117 / 0.16)",
      "rgb(122 94 0 / 0.14)",
      "rgb(125 16 42 / 0.14)",
    ],
    districtStroke: "rgb(56 61 74 / 0.32)",
    street: "rgb(73 78 92 / 0.24)",
    mainStreet: "rgb(35 40 52 / 0.62)",
    viewFill: "rgb(43 84 189 / 0.15)",
    viewStroke: "#2b54bd",
    agentHalo: "rgb(0 115 117 / 0.28)",
    agentDot: "#007375",
    agentRing: "#ffffff",
  },
};
