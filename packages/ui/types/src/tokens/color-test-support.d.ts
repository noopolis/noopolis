export type Rgba = [number, number, number, number];
export declare function parseColor(text: string): Rgba;
/** Lays a translucent colour over an opaque one. */
export declare function over(top: Rgba, bottom: Rgba): Rgba;
/** WCAG contrast ratio of two opaque colours. */
export declare function contrast(a: Rgba, b: Rgba): number;
export declare const deficiencies: {
    readonly protanopia: readonly [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998];
    readonly deuteranopia: readonly [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881];
    readonly tritanopia: readonly [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039];
};
export type Deficiency = keyof typeof deficiencies;
/** OKLab distance x100 between two colours as a viewer with the given deficiency (or typical vision) sees them. */
export declare function distance(a: Rgba, b: Rgba, deficiency?: Deficiency): number;
/** Chroma (x100) and hue angle in degrees as a viewer with the given deficiency sees the colour. */
export declare function hue(c: Rgba, deficiency?: Deficiency): {
    chroma: number;
    angle: number;
};
/** Every custom property a stylesheet declares, by selector block, with var() aliases left as written. */
export declare function declarations(url: URL): Map<string, Map<string, string>>;
