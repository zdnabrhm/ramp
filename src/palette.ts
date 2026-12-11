import chroma from "chroma-js";
import {
  REFERENCE_FAMILIES,
  SHADE_NUMBERS,
  type ReferenceFamily,
  type ReferenceShade,
  type ShadeNumber,
} from "./reference-palettes.js";

export type HexColor = string & { readonly __brand: "HexColor" };

export type PaletteAlgorithm = "uicolors" | "oklch";

export type Shade = {
  readonly number: ShadeNumber;
  readonly hex: HexColor;
  readonly hsl: {
    readonly h: number;
    readonly s: number;
    readonly l: number;
  };
  readonly oklch: {
    readonly l: number;
    readonly c: string;
    readonly h: number;
  };
  readonly locked: boolean;
};

export type Palette = {
  readonly input: HexColor;
  readonly algorithm: PaletteAlgorithm;
  readonly closestFamily?: string;
  readonly shades: readonly Shade[];
};

export type GenerateOptions = {
  readonly algorithm?: PaletteAlgorithm;
  readonly lockShade?: ShadeNumber;
};

const HEX_PATTERN = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const GRAY_SATURATION_THRESHOLD = 0.15;
const OKLCH_LIGHTNESS_RAMP = [
  0.975, 0.945, 0.89, 0.8, 0.7, 0.6, 0.51, 0.43, 0.36, 0.29, 0.21,
] as const;

export function parseHex(raw: string): HexColor {
  const trimmed = raw.trim();
  const match = HEX_PATTERN.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid hex color: "${raw}". Expected 3 or 6 hex digits (e.g. 086839 or #086839).`);
  }
  return chroma(trimmed).hex() as HexColor;
}

export function parseShadeNumber(raw: string): ShadeNumber {
  const num = Number(raw);
  if (!SHADE_NUMBERS.includes(num as ShadeNumber)) {
    throw new Error(`Invalid shade: "${raw}". Expected one of: ${SHADE_NUMBERS.join(", ")}.`);
  }
  return num as ShadeNumber;
}

export function generatePalette(input: HexColor, options: GenerateOptions = {}): Palette {
  const algorithm = options.algorithm ?? "uicolors";
  if (algorithm === "oklch") {
    return generateOklchPalette(input, options.lockShade);
  }
  return generateUiColorsPalette(input, options.lockShade);
}

function generateUiColorsPalette(input: HexColor, lockShade?: ShadeNumber): Palette {
  const inputSaturation = chroma(input).get("hsl.s");
  const candidates = REFERENCE_FAMILIES.filter((family) =>
    inputSaturation > GRAY_SATURATION_THRESHOLD ? !family.isGray : family.isGray,
  );

  const closestFamily = findClosestFamily(input, candidates);
  const anchorShade = findClosestShadeByLightness(input, closestFamily.shades);

  const hueShift = safeHslHue(input) - safeHslHue(anchorShade.hex);
  const anchorSaturation = chroma(anchorShade.hex).get("hsl.s");
  const saturationRatio =
    anchorSaturation > 0 ? inputSaturation / anchorSaturation : inputSaturation > 0 ? 1 : 0;

  let shades = closestFamily.shades.map((referenceShade) => {
    const isAnchor = referenceShade.number === anchorShade.number;
    const hex = isAnchor
      ? input
      : shiftReferenceShade(referenceShade.hex, hueShift, saturationRatio);
    return buildShade(referenceShade.number, hex, isAnchor);
  });

  if (lockShade !== undefined) {
    shades = lockInputToShade(input, shades, lockShade);
  }

  return {
    input,
    algorithm: "uicolors",
    closestFamily: closestFamily.name,
    shades,
  };
}

function generateOklchPalette(input: HexColor, lockShade?: ShadeNumber): Palette {
  const color = chroma(input);
  const inputL = color.get("oklch.l");
  const inputC = color.get("oklch.c");
  const rawHue = color.get("oklch.h");
  const inputH = Number.isFinite(rawHue) ? rawHue : 0;

  const anchorIndex =
    lockShade !== undefined
      ? SHADE_NUMBERS.indexOf(lockShade)
      : findClosestLightnessIndex(inputL);

  const lightnessRamp = buildMonotonicLightnessRamp(inputL, anchorIndex);
  const inputBell = Math.max(chromaBell(inputL), 0.15);
  const maxChromaCap = inputC * 1.15;

  const shades = SHADE_NUMBERS.map((shadeNumber, index) => {
    if (index === anchorIndex) {
      return buildShade(shadeNumber, input, true);
    }

    const targetL = lightnessRamp[index]!;
    const rawC = inputC < 0.005 ? 0 : Math.min(maxChromaCap, inputC * (chromaBell(targetL) / inputBell));
    const hex = gamutMapOklch(targetL, rawC, inputH);
    return buildShade(shadeNumber, hex, false);
  });

  return {
    input,
    algorithm: "oklch",
    shades,
  };
}

function findClosestLightnessIndex(inputL: number): number {
  let bestIndex = 0;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (let i = 0; i < OKLCH_LIGHTNESS_RAMP.length; i++) {
    const diff = Math.abs(OKLCH_LIGHTNESS_RAMP[i]! - inputL);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIndex = i;
    }
  }

  return bestIndex;
}

function buildMonotonicLightnessRamp(anchorL: number, anchorIndex: number): number[] {
  const origTop = OKLCH_LIGHTNESS_RAMP[0];
  const origBottom = OKLCH_LIGHTNESS_RAMP[OKLCH_LIGHTNESS_RAMP.length - 1]!;
  const origAnchor = OKLCH_LIGHTNESS_RAMP[anchorIndex]!;

  const targetTop = Math.min(0.99, Math.max(origTop, anchorL + 0.02));
  const targetBottom = Math.max(0.08, Math.min(origBottom, anchorL - 0.02));

  return OKLCH_LIGHTNESS_RAMP.map((origL, index) => {
    if (index === anchorIndex) return anchorL;
    if (index < anchorIndex) {
      const span = origTop - origAnchor;
      const t = span > 0 ? (origL - origAnchor) / span : (anchorIndex - index) / anchorIndex;
      return anchorL + t * (targetTop - anchorL);
    }
    const span = origAnchor - origBottom;
    const tailCount = OKLCH_LIGHTNESS_RAMP.length - 1 - anchorIndex;
    const t = span > 0 ? (origAnchor - origL) / span : (index - anchorIndex) / tailCount;
    return anchorL - t * (anchorL - targetBottom);
  });
}

function chromaBell(lightness: number): number {
  const clamped = Math.min(0.99, Math.max(0.01, lightness));
  return Math.pow(Math.sin(Math.PI * clamped), 1.15);
}

function gamutMapOklch(l: number, targetC: number, h: number): HexColor {
  if (targetC <= 0 || !chroma.oklch(l, targetC, h).clipped()) {
    return chroma.oklch(l, targetC, h).hex() as HexColor;
  }

  let low = 0;
  let high = targetC;
  for (let i = 0; i < 16; i++) {
    const mid = (low + high) / 2;
    if (chroma.oklch(l, mid, h).clipped()) {
      high = mid;
    } else {
      low = mid;
    }
  }

  return chroma.oklch(l, low, h).hex() as HexColor;
}

function safeHslHue(hex: string): number {
  const hue = chroma(hex).get("hsl.h");
  return Number.isFinite(hue) ? hue : 0;
}

function findClosestFamily(input: HexColor, families: readonly ReferenceFamily[]): ReferenceFamily {
  let bestFamily = families[0];
  let bestDelta = Number.POSITIVE_INFINITY;

  for (const family of families) {
    for (const shade of family.shades) {
      const delta = chroma.deltaE(input, shade.hex);
      if (delta < bestDelta) {
        bestDelta = delta;
        bestFamily = family;
      }
    }
  }

  if (!bestFamily) {
    throw new Error("No reference color families available.");
  }

  return bestFamily;
}

function findClosestShadeByLightness(
  input: HexColor,
  shades: readonly ReferenceShade[],
): ReferenceShade {
  const inputLightness = chroma(input).get("hsl.l");
  let bestShade = shades[0];
  let bestDiff = Number.POSITIVE_INFINITY;

  for (const shade of shades) {
    const diff = Math.abs(chroma(shade.hex).get("hsl.l") - inputLightness);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestShade = shade;
    }
  }

  if (!bestShade) {
    throw new Error("Reference family has no shades.");
  }

  return bestShade;
}

function shiftReferenceShade(hex: string, hueShift: number, saturationRatio: number): HexColor {
  const saturation = chroma(hex).get("hsl.s") * saturationRatio;
  let hue = (safeHslHue(hex) + hueShift) % 360;
  if (hue < 0) hue += 360;
  const adjusted = chroma(hex).set("hsl.s", saturation).hex();
  return chroma(adjusted).set("hsl.h", hue).hex() as HexColor;
}

function lockInputToShade(
  input: HexColor,
  shades: readonly Shade[],
  targetShade: ShadeNumber,
): Shade[] {
  const target = shades.find((shade) => shade.number === targetShade);
  if (!target) {
    throw new Error(`Shade ${targetShade} not found in palette.`);
  }

  const inputL = chroma(input).get("hsl.l") * 100;
  const targetL = chroma(target.hex).get("hsl.l") * 100;
  const deltaL = inputL - targetL;

  const inputS = chroma(input).get("hsl.s") * 100;
  const targetS = chroma(target.hex).get("hsl.s") * 100;
  const deltaS = inputS - targetS;

  const deltaH = safeHslHue(input) - safeHslHue(target.hex);

  return shades.map((shade) => {
    if (shade.number === targetShade) {
      return buildShade(shade.number, input, true);
    }

    const currentL = chroma(shade.hex).get("hsl.l") * 100;
    const rawScale = currentL < targetL + 1 ? currentL / targetL : (100 - currentL) / targetL;
    const scale = Math.min(1, rawScale);

    const nextL = (currentL + scale * deltaL) / 100;
    const nextS = (chroma(shade.hex).get("hsl.s") * 100 + deltaS) / 100;
    const nextH = safeHslHue(shade.hex) + deltaH;

    let hex = chroma(shade.hex).set("hsl.l", nextL).hex();
    hex = chroma(hex).set("hsl.s", nextS).hex();
    hex = chroma(hex).set("hsl.h", nextH).hex();

    return buildShade(shade.number, hex as HexColor, false);
  });
}

function buildShade(number: ShadeNumber, hex: HexColor, locked: boolean): Shade {
  const color = chroma(hex);
  const hslHue = color.get("hsl.h");
  const oklchHue = color.get("oklch.h");

  return {
    number,
    hex,
    hsl: {
      h: Number.isFinite(hslHue) ? Math.round(hslHue) : 0,
      s: Math.round(color.get("hsl.s") * 100),
      l: Math.round(color.get("hsl.l") * 100),
    },
    oklch: {
      l: Math.round(color.get("oklch.l") * 100),
      c: (color.get("oklch.c") * 100).toFixed(1),
      h: Number.isFinite(oklchHue) ? Math.round(oklchHue) : 0,
    },
    locked,
  };
}
