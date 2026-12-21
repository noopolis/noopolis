/** The world's layout preview: soft light over the stage's own gradient, the ground faintest, roofs brightest. */
export declare const layoutPreviewTones: {
    readonly ground: "rgb(255 255 255 / 0.03)";
    readonly footprint: "rgb(255 255 255 / 0.05)";
    readonly mass: "rgb(255 255 255 / 0.07)";
    readonly roof: "rgb(255 255 255 / 0.1)";
};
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
export declare const minimapTones: Readonly<Record<"dark" | "light", MinimapPalette>>;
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
export declare const trafficHeatmapTones: Readonly<Record<"dark" | "light", TrafficHeatmapPalette>>;
/** Moltnet's phone colours for the screen painted on a phone in a hand: the same values as the --moltnet-* tokens in
 * app-colors.css. `tones` colour a room's or a post's avatar, in order. */
export declare const moltnetTones: {
    readonly bg: "#070908";
    readonly panel: "#0d100e";
    readonly panel2: "#131714";
    readonly line: "#2a322c";
    readonly ink: "#eef3ef";
    readonly mute: "#8a958d";
    readonly green: "#3ddc84";
    readonly greenDim: "#1f6b43";
    readonly coral: "#ff6a5c";
    readonly tones: readonly ["#3ddc84", "#8bd3ff", "#f5c451", "#ff6a5c", "#6ef5a7"];
};
