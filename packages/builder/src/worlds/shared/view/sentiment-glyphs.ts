// Built-in 20x20 vector emoji glyphs for agent sentiment speech bubbles.
// Drawing fixed vector paths instead of system emoji fonts guarantees identical rendering
// in headless Chrome and on macOS, crisp scaling at any zoom, and full colour-token styling.
import type { AgentSentiment } from "../../contract/live-sentiment.ts";

const SVG_NS = "http://www.w3.org/2000/svg";
const cutout = "var(--sentiment-bubble-fill)";
const highlight = "var(--sentiment-bubble-ink)";

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

export function createSentimentGlyph(sentiment: AgentSentiment): SVGSVGElement {
  const svg = svgEl("svg", {
    class: "city-sentiment-glyph",
    viewBox: "0 0 20 20",
    "aria-hidden": "true",
    focusable: "false",
  });

  switch (sentiment) {
    case "love":
      svg.append(
        svgEl("path", {
          d: "M10 17.2C10 17.2 3 12.6 3 7.6C3 5.1 4.9 3.3 7.2 3.3C8.6 3.3 9.5 4.1 10 5.1C10.5 4.1 11.4 3.3 12.8 3.3C15.1 3.3 17 5.1 17 7.6C17 12.6 10 17.2 10 17.2Z",
          fill: "currentColor",
        }),
        svgEl("circle", { cx: "6.8", cy: "6.8", r: "1.05", fill: highlight, opacity: "0.7" }),
      );
      return svg;

    case "excited":
      svg.append(
        svgEl("path", {
          d: "M10 2L11.8 7.5L17.4 9.4L11.8 11.3L10 17L8.2 11.3L2.6 9.4L8.2 7.5Z",
          fill: "currentColor",
        }),
        svgEl("path", {
          d: "M15.8 2.4L16.4 4.1L18.1 4.7L16.4 5.3L15.8 7L15.2 5.3L13.5 4.7L15.2 4.1Z",
          fill: highlight,
          opacity: "0.9",
        }),
        svgEl("circle", { cx: "4.4", cy: "15.2", r: "1.1", fill: "currentColor" }),
      );
      return svg;

    case "happy":
      svg.append(
        svgEl("circle", { cx: "10", cy: "10", r: "7.8", fill: "currentColor" }),
        svgEl("circle", { cx: "7.2", cy: "8.4", r: "1.15", fill: cutout }),
        svgEl("circle", { cx: "12.8", cy: "8.4", r: "1.15", fill: cutout }),
        svgEl("path", {
          d: "M6.5 11.5Q10 15.1 13.5 11.5",
          fill: "none",
          stroke: cutout,
          "stroke-width": "1.75",
          "stroke-linecap": "round",
        }),
      );
      return svg;

    case "tired":
      svg.append(
        svgEl("path", {
          d: "M3.8 7.2H10.8L3.8 14.8H10.8",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "2.1",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        }),
        svgEl("path", {
          d: "M12.2 3.8H16.8L12.2 8.6H16.8",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.65",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        }),
      );
      return svg;

    case "hungry":
      svg.append(
        svgEl("path", {
          d: "M3.2 10.6H16.8C16.5 14.4 13.7 16.6 10 16.6C6.3 16.6 3.5 14.4 3.2 10.6Z",
          fill: "currentColor",
        }),
        svgEl("path", {
          d: "M7.4 17.2H12.6",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.6",
          "stroke-linecap": "round",
        }),
        svgEl("path", {
          d: "M7.2 8.4Q6.1 6.4 7.4 4.4M10.2 8.0Q9.1 6.0 10.4 4.0M13.0 8.4Q11.9 6.4 13.2 4.4",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.45",
          "stroke-linecap": "round",
        }),
      );
      return svg;

    case "lonely":
      svg.append(
        svgEl("circle", {
          cx: "10",
          cy: "10",
          r: "7.3",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.75",
        }),
        svgEl("path", {
          d: "M6.2 9.0Q7.5 10.4 8.8 9.0M11.2 9.0Q12.5 10.4 13.8 9.0",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.5",
          "stroke-linecap": "round",
        }),
        svgEl("path", {
          d: "M7.8 13.4H12.2",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.55",
          "stroke-linecap": "round",
        }),
      );
      return svg;

    case "annoyed":
      svg.append(
        svgEl("circle", { cx: "10", cy: "10", r: "7.8", fill: "currentColor" }),
        svgEl("path", {
          d: "M5.8 6.8L8.9 8.2M14.2 6.8L11.1 8.2",
          fill: "none",
          stroke: cutout,
          "stroke-width": "1.55",
          "stroke-linecap": "round",
        }),
        svgEl("circle", { cx: "7.3", cy: "9.6", r: "1.05", fill: cutout }),
        svgEl("circle", { cx: "12.7", cy: "9.6", r: "1.05", fill: cutout }),
        svgEl("path", {
          d: "M6.7 13.8Q10 11.7 13.3 13.8",
          fill: "none",
          stroke: cutout,
          "stroke-width": "1.65",
          "stroke-linecap": "round",
        }),
      );
      return svg;

    case "doubtful":
      svg.append(
        svgEl("path", {
          d: "M6.9 6.9C6.9 4.7 8.3 3.4 10.2 3.4C12.1 3.4 13.4 4.6 13.4 6.3C13.4 8.1 11.4 8.8 10.4 9.8C9.9 10.3 9.9 11.0 9.9 11.8",
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "2.35",
          "stroke-linecap": "round",
        }),
        svgEl("circle", { cx: "10", cy: "15.7", r: "1.45", fill: "currentColor" }),
      );
      return svg;

    case "sad":
      svg.append(
        svgEl("circle", { cx: "10", cy: "10", r: "7.8", fill: "currentColor" }),
        svgEl("circle", { cx: "7.2", cy: "8.5", r: "1.1", fill: cutout }),
        svgEl("circle", { cx: "12.8", cy: "8.5", r: "1.1", fill: cutout }),
        svgEl("path", {
          d: "M6.6 13.9Q10 10.8 13.4 13.9",
          fill: "none",
          stroke: cutout,
          "stroke-width": "1.65",
          "stroke-linecap": "round",
        }),
        svgEl("path", {
          d: "M14.7 10.6C14.7 10.6 13.4 12.6 13.4 13.6A1.3 1.3 0 0 0 16.0 13.6C16.0 12.6 14.7 10.6 14.7 10.6Z",
          fill: highlight,
        }),
      );
      return svg;
  }
}
