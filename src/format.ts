import type { Palette } from "./palette.js";

const HEADERS = ["Shade", "Hex", "HSL", "OKLCH", "Locked"] as const;

export function formatPaletteTable(palette: Palette): string {
  const rows = palette.shades.map((shade) => [
    String(shade.number),
    shade.hex,
    `${shade.hsl.h} ${shade.hsl.s}% ${shade.hsl.l}%`,
    `${shade.oklch.l}% ${shade.oklch.c}% ${shade.oklch.h}`,
    shade.locked ? "Yes" : "",
  ]);

  const widths = HEADERS.map((header, columnIndex) =>
    Math.max(header.length, ...rows.map((row) => (row[columnIndex] ?? "").length)),
  );

  const separator = widths.map((width) => "-".repeat(width));

  return [HEADERS, separator, ...rows]
    .map((cells) =>
      cells
        .map((cell, index) => cell.padEnd(widths[index] ?? 0))
        .join("  ")
        .trimEnd(),
    )
    .join("\n");
}
