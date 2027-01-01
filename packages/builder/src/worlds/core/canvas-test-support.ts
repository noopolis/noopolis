// For tests: a canvas without a page. It has real listeners, as what draws on a canvas also waits for its graphics card to come back.
export const standInCanvas = <More extends object>(more?: More): HTMLCanvasElement & More =>
  Object.assign(new EventTarget() as HTMLCanvasElement, more);
