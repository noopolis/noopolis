// "1 agent", "3 agents".
export const count = (n: number, one: string, many = one + "s"): string => n + " " + (n === 1 ? one : many);

// Robot faces unless the page asks for photo portraits (?faces=portraits).
export const robotFaces: boolean =
  typeof location !== "undefined" && new URLSearchParams(location.search).get("faces") !== "portraits";

// The four group colours, from ink to face tint.
export const palettes = {
  blue: { ink: "#4057bb", deep: "#2b408e", light: "#e2e7fb", mid: "#a9b8ee", face: "#c6d0f5" },
  coral: { ink: "#ae513d", deep: "#873b2e", light: "#f8dfd2", mid: "#e3ae96", face: "#f2c7ad" },
  green: { ink: "#38755c", deep: "#295d49", light: "#d9eadd", mid: "#95bca1", face: "#b7d6bc" },
  gold: { ink: "#8e6a27", deep: "#735322", light: "#f6e9c6", mid: "#d3ba79", face: "#e8d49d" },
};
