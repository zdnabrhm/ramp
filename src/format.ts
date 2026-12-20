import { hexToOklch, hexToRgb255, shortestHueDelta } from "./color.ts";
import type { Palette, Shade } from "./palette.ts";
import type { ShadcnTokens, Theme, TokenValue } from "./theme.ts";

export type PaletteOutputFormat = "table" | "json";
export type OutputFormat = "table" | "json" | "shadcn" | "tailwind" | "css";

export type TableOptions = {
  readonly color?: boolean;
};

const ANSI_PATTERN = /\x1b\[[0-9;]*m/g;
const RESET = "\x1b[0m";
const GREEN = "\x1b[32m";
const YELLOW = "\x1b[33m";
const DIM = "\x1b[2m";

const TOKEN_ENTRIES: readonly (readonly [keyof ShadcnTokens, string])[] = [
  ["background", "--background"],
  ["foreground", "--foreground"],
  ["card", "--card"],
  ["cardForeground", "--card-foreground"],
  ["popover", "--popover"],
  ["popoverForeground", "--popover-foreground"],
  ["primary", "--primary"],
  ["primaryForeground", "--primary-foreground"],
  ["secondary", "--secondary"],
  ["secondaryForeground", "--secondary-foreground"],
  ["muted", "--muted"],
  ["mutedForeground", "--muted-foreground"],
  ["accent", "--accent"],
  ["accentForeground", "--accent-foreground"],
  ["destructive", "--destructive"],
  ["destructiveForeground", "--destructive-foreground"],
  ["border", "--border"],
  ["input", "--input"],
  ["ring", "--ring"],
  ["chart1", "--chart-1"],
  ["chart2", "--chart-2"],
  ["chart3", "--chart-3"],
  ["chart4", "--chart-4"],
  ["chart5", "--chart-5"],
];

export function formatPalette(
  palette: Palette,
  format: PaletteOutputFormat = "table",
  options: TableOptions = {},
): string {
  switch (format) {
    case "table":
      return formatPaletteTable(palette, options);
    case "json":
      return JSON.stringify(palette, null, 2);
  }
}

export function formatTheme(
  theme: Theme,
  format: OutputFormat = "table",
  options: TableOptions = {},
): string {
  switch (format) {
    case "table":
      return formatThemeTable(theme, options);
    case "json":
      return JSON.stringify(theme, null, 2);
    case "shadcn":
      return formatShadcnCss(theme);
    case "tailwind":
      return formatTailwindCss(theme);
    case "css":
      return formatRelativeCss(theme);
  }
}

export function formatPaletteTable(palette: Palette, options: TableOptions = {}): string {
  const color = Boolean(options.color);
  const headers = color
    ? ["Swatch", "Shade", "Hex", "HSL", "OKLCH", "Contrast", "Locked"]
    : ["Shade", "Hex", "HSL", "OKLCH", "Contrast", "Locked"];

  const rows = palette.shades.map((shade) => {
    const base = [
      String(shade.number),
      shade.hex,
      `${shade.hsl.h} ${shade.hsl.s}% ${shade.hsl.l}%`,
      `${Math.round(shade.oklch.l * 100)}% ${shade.oklch.c.toFixed(3)} ${shade.oklch.h}`,
      formatContrastCell(shade, color),
      shade.locked ? "Yes" : "",
    ];
    return color ? [formatSwatch(shade), ...base] : base;
  });

  const widths = headers.map((header, columnIndex) =>
    Math.max(
      visibleLength(header),
      ...rows.map((row) => visibleLength(row[columnIndex] ?? "")),
    ),
  );

  const separator = widths.map((width) => "-".repeat(width));

  return [headers, separator, ...rows]
    .map((cells) =>
      cells
        .map((cell, index) => padVisibleEnd(cell, widths[index] ?? 0))
        .join("  ")
        .trimEnd(),
    )
    .join("\n");
}

export function formatThemeTable(theme: Theme, options: TableOptions = {}): string {
  const sections: readonly (readonly [string, Palette])[] = [
    ["Brand", theme.brand],
    ["Neutral", theme.neutral],
    ["Destructive", theme.semantic.destructive],
    ["Warning", theme.semantic.warning],
    ["Success", theme.semantic.success],
    ["Info", theme.semantic.info],
  ];

  return sections
    .map(([label, palette]) => `${label}\n${formatPaletteTable(palette, options)}`)
    .join("\n\n");
}

function formatShadcnCss(theme: Theme): string {
  const formatBlock = (selector: string, tokens: ShadcnTokens) => [
    `${selector} {`,
    ...TOKEN_ENTRIES.map(([key, cssName]) => `  ${cssName}: ${toCssOklch(tokens[key].oklch)};`),
    "}",
  ];

  return [
    ...formatBlock(":root", theme.tokens.light),
    "",
    ...formatBlock(".dark", theme.tokens.dark),
  ].join("\n");
}

function formatTailwindCss(theme: Theme): string {
  const groups: readonly (readonly [string, Palette])[] = [
    ["brand", theme.brand],
    ["neutral", theme.neutral],
    ["destructive", theme.semantic.destructive],
    ["warning", theme.semantic.warning],
    ["success", theme.semantic.success],
    ["info", theme.semantic.info],
  ];

  const lines = ["@theme {"];
  for (const [name, palette] of groups) {
    for (const shade of palette.shades) {
      lines.push(`  --color-${name}-${shade.number}: ${toCssOklch(shade.oklch)};`);
    }
  }
  lines.push("}");
  return lines.join("\n");
}

function formatRelativeCss(theme: Theme): string {
  const inputOklch = hexToOklch(theme.input);
  const lines = [":root {", `  --brand: ${theme.input};`];

  for (const shade of theme.brand.shades) {
    const l = shade.oklch.l.toFixed(3);
    const cExpr = formatRelativeChroma(inputOklch.c, shade.oklch.c);
    const hExpr = formatRelativeHue(inputOklch.h, shade.oklch.h, shade.oklch.c);
    lines.push(`  --brand-${shade.number}: oklch(from var(--brand) ${l} ${cExpr} ${hExpr});`);
  }

  for (const shade of theme.neutral.shades) {
    const l = shade.oklch.l.toFixed(3);
    const maxC = shade.oklch.c.toFixed(3);
    const cExpr = shade.oklch.c < 0.001 ? "0" : `min(c, ${maxC})`;
    lines.push(`  --neutral-${shade.number}: oklch(from var(--brand) ${l} ${cExpr} h);`);
  }

  const lightAccentBrand = findShadeNumberByHex(theme.brand, theme.tokens.light.accent);
  const lightAccentRef =
    lightAccentBrand !== undefined
      ? `var(--brand-${lightAccentBrand})`
      : `var(--neutral-${findShadeNumberByHex(theme.neutral, theme.tokens.light.accent) ?? 100})`;

  lines.push(
    "",
    "  --background: oklch(1.000 0.000 0);",
    "  --foreground: var(--neutral-950);",
    "  --card: var(--background);",
    "  --card-foreground: var(--foreground);",
    "  --popover: var(--background);",
    "  --popover-foreground: var(--foreground);",
    `  --primary: var(--brand-${findShadeNumberByHex(theme.brand, theme.tokens.light.primary) ?? 600});`,
    `  --primary-foreground: ${toCssOklch(theme.tokens.light.primaryForeground.oklch)};`,
    "  --secondary: var(--neutral-100);",
    "  --secondary-foreground: var(--neutral-900);",
    "  --muted: var(--neutral-100);",
    `  --muted-foreground: var(--neutral-${findShadeNumberByHex(theme.neutral, theme.tokens.light.mutedForeground) ?? 700});`,
    `  --accent: ${lightAccentRef};`,
    `  --accent-foreground: ${toCssOklch(theme.tokens.light.accentForeground.oklch)};`,
    `  --destructive: ${toCssOklch(theme.tokens.light.destructive.oklch)};`,
    `  --destructive-foreground: ${toCssOklch(theme.tokens.light.destructiveForeground.oklch)};`,
    "  --border: var(--neutral-200);",
    "  --input: var(--neutral-200);",
    "  --ring: var(--brand-500);",
    "}",
    "",
    ".dark {",
    "  --background: oklch(from var(--brand) 0.145 min(c, 0.006) h);",
    "  --foreground: var(--neutral-50);",
    "  --card: oklch(from var(--brand) 0.205 min(c, 0.008) h);",
    "  --card-foreground: var(--neutral-50);",
    "  --popover: var(--card);",
    "  --popover-foreground: var(--neutral-50);",
    `  --primary: var(--brand-${findShadeNumberByHex(theme.brand, theme.tokens.dark.primary) ?? 400});`,
    `  --primary-foreground: ${toCssOklch(theme.tokens.dark.primaryForeground.oklch)};`,
    "  --secondary: var(--neutral-800);",
    "  --secondary-foreground: var(--neutral-50);",
    "  --muted: var(--neutral-800);",
    `  --muted-foreground: var(--neutral-${findShadeNumberByHex(theme.neutral, theme.tokens.dark.mutedForeground) ?? 300});`,
    "  --accent: var(--neutral-800);",
    `  --accent-foreground: ${toCssOklch(theme.tokens.dark.accentForeground.oklch)};`,
    `  --destructive: ${toCssOklch(theme.tokens.dark.destructive.oklch)};`,
    `  --destructive-foreground: ${toCssOklch(theme.tokens.dark.destructiveForeground.oklch)};`,
    "  --border: var(--neutral-800);",
    "  --input: var(--neutral-800);",
    "  --ring: var(--primary);",
    "}",
  );

  return lines.join("\n");
}

function formatRelativeChroma(inputC: number, targetC: number): string {
  if (inputC < 0.004 || targetC < 0.001) return "0";
  const ratio = targetC / inputC;
  if (Math.abs(ratio - 1) < 0.005) return "c";
  return `calc(c * ${ratio.toFixed(3)})`;
}

function formatRelativeHue(inputH: number, targetH: number, targetC: number): string {
  if (targetC < 0.001) return "h";
  const delta = Math.round(shortestHueDelta(inputH, targetH));
  if (delta === 0) return "h";
  return delta > 0 ? `calc(h + ${delta})` : `calc(h - ${Math.abs(delta)})`;
}

function findShadeNumberByHex(palette: Palette, token: TokenValue): number | undefined {
  return palette.shades.find((shade) => shade.hex === token.hex)?.number;
}

function formatSwatch(shade: Shade): string {
  const [r, g, b] = hexToRgb255(shade.hex);
  return `\x1b[48;2;${r};${g};${b}m      ${RESET}`;
}

function formatContrastCell(shade: Shade, color: boolean): string {
  const white = formatRatioPart("W", shade.contrast.onWhite, color);
  const dark = formatRatioPart("D", shade.contrast.onDark, color);
  return `${white}  ${dark}`;
}

function formatRatioPart(label: string, ratio: number, color: boolean): string {
  const badge = ratio >= 7 ? "AAA" : ratio >= 4.5 ? "AA" : ratio >= 3 ? "AA+" : "";
  const text = `${label} ${ratio.toFixed(1).padStart(4)}${badge ? ` ${badge.padEnd(3)}` : "    "}`;
  if (!color) return text;
  if (ratio >= 7) return `${GREEN}${text}${RESET}`;
  if (ratio >= 4.5) return `${GREEN}${text}${RESET}`;
  if (ratio >= 3) return `${YELLOW}${text}${RESET}`;
  return `${DIM}${text}${RESET}`;
}

function visibleLength(value: string): number {
  return value.replace(ANSI_PATTERN, "").length;
}

function padVisibleEnd(value: string, targetWidth: number): string {
  const pad = Math.max(0, targetWidth - visibleLength(value));
  return `${value}${" ".repeat(pad)}`;
}

function toCssOklch(oklch: { readonly l: number; readonly c: number; readonly h: number }): string {
  return `oklch(${oklch.l.toFixed(3)} ${oklch.c.toFixed(3)} ${oklch.h})`;
}
