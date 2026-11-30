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
