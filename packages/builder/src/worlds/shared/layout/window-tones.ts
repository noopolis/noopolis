// Named street-window looks. Place data names the look. The paint is a token in src/ui/colors.css.

const tokens = { "red-light": "var(--window-red)" } as const;

export type WindowTone = keyof typeof tokens;

export function windowToneColor(tone: string): string | undefined {
  return tokens[tone as WindowTone];
}
