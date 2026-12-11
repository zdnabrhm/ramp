import chroma from "chroma-js";
import type { HexColor, Palette, Shade } from "./palette.js";
import type { ShadeNumber } from "./reference-palettes.js";

export type OutputFormat = "table" | "json" | "shadcn";

const TABLE_HEADERS = ["Shade", "Hex", "HSL", "OKLCH", "Locked"] as const;
const DARK_SURFACE_HEX = "#09090b";
const WCAG_AA_RATIO = 4.5;

export function formatPalette(palette: Palette, format: OutputFormat = "table"): string {
  switch (format) {
    case "table":
      return formatPaletteTable(palette);
    case "json":
      return JSON.stringify(palette, null, 2);
    case "shadcn":
      return formatShadcnCss(palette);
  }
}

export function formatPaletteTable(palette: Palette): string {
  const rows = palette.shades.map((shade) => [
    String(shade.number),
    shade.hex,
    `${shade.hsl.h} ${shade.hsl.s}% ${shade.hsl.l}%`,
    `${shade.oklch.l}% ${shade.oklch.c}% ${shade.oklch.h}`,
    shade.locked ? "Yes" : "",
  ]);

  const widths = TABLE_HEADERS.map((header, columnIndex) =>
    Math.max(header.length, ...rows.map((row) => (row[columnIndex] ?? "").length)),
  );

  const separator = widths.map((width) => "-".repeat(width));

  return [TABLE_HEADERS, separator, ...rows]
    .map((cells) =>
      cells
        .map((cell, index) => cell.padEnd(widths[index] ?? 0))
        .join("  ")
        .trimEnd(),
    )
    .join("\n");
}

function formatShadcnCss(palette: Palette): string {
  const shade50 = requireShade(palette, 50);
  const shade100 = requireShade(palette, 100);
  const shade500 = requireShade(palette, 500);
  const shade900 = requireShade(palette, 900);
  const shade950 = requireShade(palette, 950);

  const lightPrimary = palette.shades.find((shade) => shade.locked)?.hex ?? palette.input;
  const lightPrimaryForeground = pickContrastingForeground(lightPrimary, shade50.hex, shade950.hex);

  const darkPrimary = pickDarkPrimary(palette);
  const darkPrimaryForeground = pickContrastingForeground(darkPrimary, shade950.hex, shade50.hex);

  return [
    ":root {",
    `  --primary: ${toCssOklch(lightPrimary)};`,
    `  --primary-foreground: ${toCssOklch(lightPrimaryForeground)};`,
    `  --accent: ${toCssOklch(shade100.hex)};`,
    `  --accent-foreground: ${toCssOklch(shade900.hex)};`,
    `  --ring: ${toCssOklch(shade500.hex)};`,
    "}",
    "",
    ".dark {",
    `  --primary: ${toCssOklch(darkPrimary)};`,
    `  --primary-foreground: ${toCssOklch(darkPrimaryForeground)};`,
    `  --accent: ${toCssOklch(shade900.hex)};`,
    `  --accent-foreground: ${toCssOklch(shade100.hex)};`,
    `  --ring: ${toCssOklch(darkPrimary)};`,
    "}",
  ].join("\n");
}

function requireShade(palette: Palette, number: ShadeNumber): Shade {
  const shade = palette.shades.find((entry) => entry.number === number);
  if (!shade) {
    throw new Error(`Palette is missing shade ${number}.`);
  }
  return shade;
}

function pickDarkPrimary(palette: Palette): HexColor {
  const preferredOrder: readonly ShadeNumber[] = [400, 500, 300, 200, 600, 100];
  for (const number of preferredOrder) {
    const shade = palette.shades.find((entry) => entry.number === number);
    if (shade && chroma.contrast(shade.hex, DARK_SURFACE_HEX) >= WCAG_AA_RATIO) {
      return shade.hex;
    }
  }
  return requireShade(palette, 400).hex;
}

function pickContrastingForeground(
  background: string,
  firstCandidate: string,
  secondCandidate: string,
): string {
  const firstRatio = chroma.contrast(background, firstCandidate);
  const secondRatio = chroma.contrast(background, secondCandidate);
  const bestCandidate = firstRatio >= secondRatio ? firstCandidate : secondCandidate;
  if (Math.max(firstRatio, secondRatio) >= WCAG_AA_RATIO) {
    return bestCandidate;
  }

  const whiteRatio = chroma.contrast(background, "#ffffff");
  const blackRatio = chroma.contrast(background, "#000000");
  return whiteRatio >= blackRatio ? "#ffffff" : "#000000";
}

function toCssOklch(hex: string): string {
  const color = chroma(hex);
  const l = color.get("oklch.l").toFixed(3);
  const c = color.get("oklch.c").toFixed(3);
  const rawH = color.get("oklch.h");
  const h = Number.isFinite(rawH) ? Math.round(rawH) : 0;
  return `oklch(${l} ${c} ${h})`;
}
