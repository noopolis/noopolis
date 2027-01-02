// Node keeps the landmark factories synchronous for CLI layouts.
export const loadLandmarkBuilders: (owners: readonly string[]) => Promise<void> = () => Promise.resolve();
