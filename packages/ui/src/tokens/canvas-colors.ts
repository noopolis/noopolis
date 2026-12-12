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

export interface TrafficHeatmapPalette {
  peopleLow: string;
  peopleMid: string;
  peopleHigh: string;
  peopleGlowLow: string;
  peopleGlowMid: string;
  peopleGlowHigh: string;
  vehiclesLow: string;
  vehiclesMid: string;
  vehiclesHigh: string;
  vehiclesGlow: string;
  transitPulse: string;
  transitStopRing: string;
  transitStopFill: string;
  hotspotHigh: string;
  hotspotMid: string;
  plazaGlow: string;
}

/** Dual-ribbon street traffic heatmap canvas colours, matching Mock 2A and colors.css roles. */
export const trafficHeatmapTones: Readonly<Record<"dark" | "light", TrafficHeatmapPalette>> = {
  dark: {
    peopleLow: "#57c9a2",
    peopleMid: "#e6b46c",
    peopleHigh: "#e47a7a",
    peopleGlowLow: "rgb(87 201 162 / 0.34)",
    peopleGlowMid: "rgb(230 180 108 / 0.36)",
    peopleGlowHigh: "rgb(228 122 122 / 0.42)",
    vehiclesLow: "#6ea8fe",
    vehiclesMid: "#a78bfa",
    vehiclesHigh: "#f4f4f6",
    vehiclesGlow: "rgb(110 168 254 / 0.38)",
    transitPulse: "#eef2ff",
    transitStopRing: "#6ea8fe",
    transitStopFill: "rgb(110 168 254 / 0.22)",
    hotspotHigh: "#e47a7a",
    hotspotMid: "#e6b46c",
    plazaGlow: "rgb(230 180 108 / 0.22)",
  },
  light: {
    peopleLow: "#007375",
    peopleMid: "#c77600",
    peopleHigh: "#bc4217",
    peopleGlowLow: "rgb(0 115 117 / 0.26)",
    peopleGlowMid: "rgb(199 118 0 / 0.28)",
    peopleGlowHigh: "rgb(188 66 23 / 0.34)",
    vehiclesLow: "#2b54bd",
    vehiclesMid: "#6c52c9",
    vehiclesHigh: "#171920",
    vehiclesGlow: "rgb(43 84 189 / 0.28)",
    transitPulse: "#ffffff",
    transitStopRing: "#2b54bd",
    transitStopFill: "rgb(43 84 189 / 0.16)",
    hotspotHigh: "#bc4217",
    hotspotMid: "#c77600",
    plazaGlow: "rgb(199 118 0 / 0.16)",
  },
};

/** Moltnet's phone colours for the screen painted on a phone in a hand: the same values as the --moltnet-* tokens in
 * app-colors.css. `tones` colour a room's or a post's avatar, in order. */
export const moltnetTones = {
  bg: "#070908", panel: "#0d100e", panel2: "#131714", line: "#2a322c", ink: "#eef3ef", mute: "#8a958d",
  green: "#3ddc84", greenDim: "#1f6b43", coral: "#ff6a5c",
  tones: ["#3ddc84", "#8bd3ff", "#f5c451", "#ff6a5c", "#6ef5a7"],
} as const;
