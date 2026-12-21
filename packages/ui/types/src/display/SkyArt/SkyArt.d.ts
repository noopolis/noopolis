import * as React from "react";
export interface SkyState {
    minute: number;
    cloud: number;
    rain: number;
    wind: number;
}
export type DialFace = "dial" | "sundial";
export declare function skyColors(minute: number): [string, string];
export declare function SkyDial({ state, face, size }: {
    state: SkyState;
    face?: DialFace;
    size?: number;
}): React.JSX.Element;
export declare function SkyArt({ kind }: {
    kind: "weather" | "daylight";
}): React.JSX.Element;
