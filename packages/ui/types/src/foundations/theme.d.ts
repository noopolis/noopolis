export declare const themes: readonly ["dark", "light"];
export type Theme = (typeof themes)[number];
export declare const THEME_STORAGE_KEY = "noopolis:theme";
export declare function isTheme(value: unknown): value is Theme;
export declare function readTheme(): Theme;
export declare function applyTheme(theme: Theme, persist?: boolean): Theme;
export declare function toggleTheme(): Theme;
