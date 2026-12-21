/** How long a pointer or keyboard focus rests on an element before its tip shows, everywhere in the app. */
export declare const TOOLTIP_DELAY_MS = 200;
/** Where a tip of `size` goes beside `anchor`: below and centred, above when there is no room below, inside the view. */
export declare function tipPosition(anchor: {
    left: number;
    top: number;
    width: number;
    height: number;
}, size: {
    width: number;
    height: number;
}, view: {
    width: number;
    height: number;
}): {
    left: number;
    top: number;
};
/** Starts the shared tooltip on a document and returns the function that stops it. */
export declare function installTooltips(doc?: Document): () => void;
