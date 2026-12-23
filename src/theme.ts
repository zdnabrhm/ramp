import {
  hexToOklch,
  normalizeHue,
  oklchToHex,
  wcagContrast,
  type Gamut,
  type HexColor,
} from "./color.ts";
import {
  WHITE_HEX,
  generateContrastRamp,
  generatePalette,
  measureBrandIntensity,
  type GenerateOptions,
  type Palette,
  type Shade,
  type ShadeNumber,
} from "./palette.ts";

export type TokenValue = {
  readonly hex: HexColor;
  readonly oklch: {
    readonly l: number;
    readonly c: number;
    readonly h: number;
  };
};

export type SemanticRamps = {
  readonly destructive: Palette;
  readonly warning: Palette;
  readonly success: Palette;
  readonly info: Palette;
};

export type ShadcnTokens = {
  readonly background: TokenValue;
  readonly foreground: TokenValue;
  readonly card: TokenValue;
  readonly cardForeground: TokenValue;
  readonly popover: TokenValue;
  readonly popoverForeground: TokenValue;
  readonly primary: TokenValue;
  readonly primaryForeground: TokenValue;
  readonly secondary: TokenValue;
  readonly secondaryForeground: TokenValue;
  readonly muted: TokenValue;
  readonly mutedForeground: TokenValue;
  readonly accent: TokenValue;
  readonly accentForeground: TokenValue;
  readonly destructive: TokenValue;
  readonly destructiveForeground: TokenValue;
  readonly border: TokenValue;
  readonly input: TokenValue;
  readonly ring: TokenValue;
  readonly chart1: TokenValue;
  readonly chart2: TokenValue;
  readonly chart3: TokenValue;
  readonly chart4: TokenValue;
  readonly chart5: TokenValue;
};

export type Theme = {
  readonly input: HexColor;
  readonly gamut: Gamut;
  readonly brand: Palette;
  readonly neutral: Palette;
  readonly semantic: SemanticRamps;
  readonly tokens: {
    readonly light: ShadcnTokens;
    readonly dark: ShadcnTokens;
  };
};

const BLACK_HEX = "#000000" as HexColor;
const WCAG_AA_RATIO = 4.5;
const LIGHT_PRIMARY_MIN_CONTRAST = 1.4;
const NEUTRAL_TINT_CURVE = [
  0.004, 0.006, 0.008, 0.01, 0.012, 0.012, 0.012, 0.01, 0.008, 0.006, 0.004,
] as const;

export function generateTheme(input: HexColor, options: GenerateOptions = {}): Theme {
  const gamut = options.gamut ?? "srgb";
  const brand = generatePalette(input, options);
  const intensity = measureBrandIntensity(input);
  const tintFactor = intensity.chroma < 0.004 ? 0 : Math.min(1, intensity.relC / 0.3);

  const neutral = generateContrastRamp({
    hue: intensity.hue,
    chromaScale: 0,
    gamut,
    maxChromaByIndex: NEUTRAL_TINT_CURVE.map((c) => c * tintFactor),
    disableHueDrift: true,
  });

  const isAchromatic = intensity.chromaScale === 0;
  const semanticScale = isAchromatic ? 1 : Math.max(0.72, intensity.chromaScale);
  const semantic: SemanticRamps = {
    destructive: generateContrastRamp({ hue: 25, chromaScale: semanticScale, gamut }),
    warning: generateContrastRamp({ hue: 75, anchorL: 0.769, chromaScale: semanticScale, gamut }),
    success: generateContrastRamp({ hue: 150, chromaScale: semanticScale, gamut }),
    info: generateContrastRamp({ hue: 250, chromaScale: semanticScale, gamut }),
  };

  const tokens = {
    light: buildLightTokens(brand, neutral, semantic, options.lockShade !== undefined),
    dark: buildDarkTokens(brand, neutral, semantic, intensity.hue, tintFactor, isAchromatic),
  };

  return {
    input,
    gamut,
    brand,
    neutral,
    semantic,
    tokens,
  };
}

function buildLightTokens(
  brand: Palette,
  neutral: Palette,
  semantic: SemanticRamps,
  hasExplicitLock: boolean,
): ShadcnTokens {
  const background = hexToken(WHITE_HEX);
  const foreground = shadeToken(requireShade(neutral, 950));
  const locked = brand.shades.find((shade) => shade.locked) ?? requireShade(brand, 600);
  const primary =
    hasExplicitLock || wcagContrast(locked.hex, WHITE_HEX) >= LIGHT_PRIMARY_MIN_CONTRAST
      ? shadeToken(locked)
      : shadeToken(requireShade(brand, 600));
  const primaryForeground = pickForeground(primary.hex, [
    shadeToken(requireShade(brand, 50)),
    shadeToken(requireShade(brand, 950)),
  ]);

  const secondary = shadeToken(requireShade(neutral, 100));
  const secondaryForeground = pickForeground(secondary.hex, [
    shadeToken(requireShade(neutral, 900)),
    shadeToken(requireShade(neutral, 950)),
  ]);

  const muted = shadeToken(requireShade(neutral, 100));
  const mutedForeground = pickReadableOnBoth(
    [600, 700, 800, 900].map((num) => shadeToken(requireShade(neutral, num as ShadeNumber))),
    [background.hex, muted.hex],
  );

  const brand100 = shadeToken(requireShade(brand, 100));
  const accent = brand100.hex === primary.hex ? shadeToken(requireShade(neutral, 100)) : brand100;
  const accentForeground = pickForeground(accent.hex, [
    shadeToken(requireShade(brand, 900)),
    shadeToken(requireShade(brand, 950)),
    shadeToken(requireShade(brand, 50)),
  ]);

  const destructive = shadeToken(requireShade(semantic.destructive, 600));
  const destructiveForeground = pickForeground(destructive.hex, [
    shadeToken(requireShade(semantic.destructive, 50)),
    shadeToken(requireShade(semantic.destructive, 950)),
  ]);

  const border = shadeToken(requireShade(neutral, 200));

  return {
    background,
    foreground,
    card: background,
    cardForeground: foreground,
    popover: background,
    popoverForeground: foreground,
    primary,
    primaryForeground,
    secondary,
    secondaryForeground,
    muted,
    mutedForeground,
    accent,
    accentForeground,
    destructive,
    destructiveForeground,
    border,
    input: border,
    ring: shadeToken(requireShade(brand, 500)),
    chart1: shadeToken(requireShade(brand, 600)),
    chart2: shadeToken(requireShade(semantic.info, 500)),
    chart3: shadeToken(requireShade(semantic.success, 500)),
    chart4: shadeToken(requireShade(semantic.warning, 500)),
    chart5: shadeToken(requireShade(semantic.destructive, 500)),
  };
}

function buildDarkTokens(
  brand: Palette,
  neutral: Palette,
  semantic: SemanticRamps,
  hue: number,
  tintFactor: number,
  isAchromatic: boolean,
): ShadcnTokens {
  const background = hexToken(oklchToHex({ l: 0.145, c: 0.006 * tintFactor, h: hue }));
  const elevated = hexToken(oklchToHex({ l: 0.205, c: 0.008 * tintFactor, h: hue }));
  const foreground = pickForeground(background.hex, [
    shadeToken(requireShade(neutral, 50)),
    shadeToken(requireShade(neutral, 100)),
  ]);
  const elevatedForeground = pickForeground(elevated.hex, [
    shadeToken(requireShade(neutral, 50)),
    shadeToken(requireShade(neutral, 100)),
  ]);

  const primary = pickDarkAccent(
    brand,
    background.hex,
    isAchromatic ? [100, 200, 300, 400] : [400, 500, 300, 200, 600, 100],
  );
  const primaryForeground = pickForeground(primary.hex, [
    shadeToken(requireShade(brand, 950)),
    shadeToken(requireShade(brand, 50)),
  ]);

  const surfaceMid = shadeToken(requireShade(neutral, 800));
  const secondaryForeground = pickForeground(surfaceMid.hex, [
    shadeToken(requireShade(neutral, 50)),
    shadeToken(requireShade(neutral, 950)),
  ]);
  const mutedForeground = pickReadableOnBoth(
    [300, 200, 100, 50].map((num) => shadeToken(requireShade(neutral, num as ShadeNumber))),
    [background.hex, surfaceMid.hex],
  );
  const accentForeground = pickForeground(surfaceMid.hex, [
    shadeToken(requireShade(brand, 50)),
    shadeToken(requireShade(neutral, 50)),
    shadeToken(requireShade(brand, 950)),
  ]);

  const destructive = pickDarkAccent(semantic.destructive, background.hex, [400, 300, 500, 200]);
  const destructiveForeground = pickForeground(destructive.hex, [
    shadeToken(requireShade(semantic.destructive, 950)),
    shadeToken(requireShade(semantic.destructive, 50)),
  ]);

  return {
    background,
    foreground,
    card: elevated,
    cardForeground: elevatedForeground,
    popover: elevated,
    popoverForeground: elevatedForeground,
    primary,
    primaryForeground,
    secondary: surfaceMid,
    secondaryForeground,
    muted: surfaceMid,
    mutedForeground,
    accent: surfaceMid,
    accentForeground,
    destructive,
    destructiveForeground,
    border: surfaceMid,
    input: surfaceMid,
    ring: primary,
    chart1: shadeToken(requireShade(brand, 400)),
    chart2: shadeToken(requireShade(semantic.info, 400)),
    chart3: shadeToken(requireShade(semantic.success, 400)),
    chart4: shadeToken(requireShade(semantic.warning, 400)),
    chart5: shadeToken(requireShade(semantic.destructive, 400)),
  };
}

function requireShade(palette: Palette, number: ShadeNumber): Shade {
  const shade = palette.shades.find((entry) => entry.number === number);
  if (!shade) {
    throw new Error(`Palette is missing shade ${number}.`);
  }
  return shade;
}

function shadeToken(shade: Shade): TokenValue {
  return { hex: shade.hex, oklch: shade.oklch };
}

function hexToken(hex: HexColor): TokenValue {
  const raw = hexToOklch(hex);
  const roundedC = Math.round(raw.c * 1000) / 1000;
  return {
    hex,
    oklch: {
      l: Math.round(raw.l * 1000) / 1000,
      c: roundedC,
      h: roundedC < 0.001 ? 0 : Math.round(normalizeHue(raw.h)) % 360,
    },
  };
}

function pickDarkAccent(
  palette: Palette,
  darkBg: HexColor,
  preferredOrder: readonly ShadeNumber[],
): TokenValue {
  for (const number of preferredOrder) {
    const shade = requireShade(palette, number);
    if (wcagContrast(shade.hex, darkBg) >= WCAG_AA_RATIO) {
      return shadeToken(shade);
    }
  }
  return shadeToken(requireShade(palette, preferredOrder[0]!));
}

function pickForeground(background: HexColor, candidates: readonly TokenValue[]): TokenValue {
  let best = candidates[0]!;
  let bestRatio = wcagContrast(background, best.hex);
  for (let i = 1; i < candidates.length; i++) {
    const candidate = candidates[i]!;
    const ratio = wcagContrast(background, candidate.hex);
    if (ratio > bestRatio) {
      best = candidate;
      bestRatio = ratio;
    }
  }
  if (bestRatio >= WCAG_AA_RATIO) return best;

  const whiteRatio = wcagContrast(background, WHITE_HEX);
  const blackRatio = wcagContrast(background, BLACK_HEX);
  return hexToken(whiteRatio >= blackRatio ? WHITE_HEX : BLACK_HEX);
}

function pickReadableOnBoth(
  candidates: readonly TokenValue[],
  backgrounds: readonly HexColor[],
): TokenValue {
  for (const candidate of candidates) {
    if (backgrounds.every((bg) => wcagContrast(candidate.hex, bg) >= WCAG_AA_RATIO)) {
      return candidate;
    }
  }
  return pickForeground(backgrounds[0]!, candidates);
}
