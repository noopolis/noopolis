// Colours that a 2D canvas paints, where CSS custom properties do not reach. They follow colors.css.

/** The world's layout preview: soft light over the stage's own gradient, the ground faintest, roofs brightest. */
export const layoutPreviewTones = {
  ground: "rgb(255 255 255 / 0.03)", footprint: "rgb(255 255 255 / 0.05)", mass: "rgb(255 255 255 / 0.07)", roof: "rgb(255 255 255 / 0.1)",
} as const;
