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
