const scrollRate = Math.log(1.04) / 100;
const stepLimit = Math.log(1.05);

export interface WheelLike { deltaMode: number; deltaY: number; ctrlKey: boolean }

export function wheelZoomStep(scale: number, event: WheelLike, pageHeight?: number): number {
  const mode = event.deltaMode;
  const unit = mode === 1 ? 16 : mode === 2 ? pageHeight ?? NaN : 1;
  // Trackpad pinches arrive as Ctrl-wheel events with much smaller pixel deltas.
  const rate = event.ctrlKey && mode === 0 ? 0.005 : scrollRate;
  const change = Math.max(-stepLimit, Math.min(stepLimit, -event.deltaY * unit * rate));
  return scale * Math.expm1(change);
}

// One press of + or - (or the + and - keys) halves or doubles the view, the same step at every distance, so a press
// in and a press out land back where they started.
export const ZOOM_STEP = 2;

/** The zoom one press lands on: in for a positive `delta`, out for a negative one. */
export const steppedZoom = (zoom: number, delta: number): number => (delta > 0 ? zoom * ZOOM_STEP : delta < 0 ? zoom / ZOOM_STEP : zoom);

/** The zoom readout, the way a map's scale reads: how wide the view is ("80 m", "450 m", "1.2 km"), its tooltip, and
 *  the zoom against the whole place as a whole percent, which tests and nothing else read. */
export function zoomReadout(metresAcross: number, ofWhole: number): { text: string; title: string; level: string } {
  const metres = Number.isFinite(metresAcross) && metresAcross > 0 ? Number(metresAcross.toPrecision(2)) : 0;
  const text = metres < 1000 ? metres + " m" : (metres < 10000 ? Number((metres / 1000).toFixed(1)) : Math.round(metres / 1000)) + " km";
  return { text, title: "The view is about " + text + " across. Press to see the whole place.", level: String(Math.round(ofWhole * 100)) };
}
