import {
  apcaContrast,
  hexToHsl,
  hexToOklch,
  maxChroma,
  normalizeHue,
  oklchToHex,
  parseHex,
  relativeLuminance,
  wcagContrast,
  type Gamut,
  type HexColor,
  type Oklch,
} from "./color.ts";
import {
  SHADE_NUMBERS,
  sampleReferenceCurve,
  type ShadeNumber,
} from "./reference-palettes.ts";

export { parseHex, SHADE_NUMBERS };
export type { Gamut, HexColor, ShadeNumber };

export type ShadeContrast = {
  readonly onWhite: number;
  readonly onDark: number;
  readonly apcaOnWhite: number;
  readonly apcaOnDark: number;
};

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
    readonly c: number;
    readonly h: number;
  };
  readonly contrast: ShadeContrast;
  readonly locked: boolean;
};

export type Palette = {
  readonly input: HexColor;
  readonly gamut: Gamut;
  readonly shades: readonly Shade[];
};

export type GenerateOptions = {
  readonly lockShade?: ShadeNumber;
  readonly gamut?: Gamut;
};

export const WHITE_HEX = "#ffffff" as HexColor;
export const DARK_SURFACE_HEX = "#09090b" as HexColor;
export const TARGET_CONTRAST_ON_WHITE = [
  1.07, 1.18, 1.42, 1.85, 2.6, 3.5, 4.9, 7.2, 10.2, 13.8, 17.6,
] as const;

const ACHROMATIC_CHROMA_THRESHOLD = 0.004;

export function parseShadeNumber(raw: string): ShadeNumber {
  const num = Number(raw);
  if (!SHADE_NUMBERS.includes(num as ShadeNumber)) {
    throw new Error(`Invalid shade: "${raw}". Expected one of: ${SHADE_NUMBERS.join(", ")}.`);
  }
  return num as ShadeNumber;
}

export function generatePalette(input: HexColor, options: GenerateOptions = {}): Palette {
  return generateOklchPalette(input, options.lockShade, options.gamut ?? "srgb");
}

export function generateContrastRamp(params: {
  readonly hue: number;
  readonly chromaScale: number;
  readonly gamut: Gamut;
  readonly anchorL?: number;
  readonly maxChromaByIndex?: readonly number[];
  readonly disableHueDrift?: boolean;
}): Palette {
  const anchorL = params.anchorL ?? 0.6;
  const hue = normalizeHue(params.hue);
  const shades = SHADE_NUMBERS.map((shadeNumber, index) => {
    const targetRatio = TARGET_CONTRAST_ON_WHITE[index]!;
    const fixedMaxC = params.maxChromaByIndex?.[index];
    const resolved = solveContrastShade({
      targetRatio,
      baseHue: hue,
      anchorL,
      chromaScale: params.chromaScale,
      hueDriftWeight: params.disableHueDrift ? 0 : 1,
      gamut: params.gamut,
      fixedChroma: fixedMaxC,
    });
    return buildShade(shadeNumber, resolved.hex, false, resolved.oklch);
  });

  const input = shades[5]!.hex;
  return {
    input,
    gamut: params.gamut,
    shades,
  };
}

export function measureBrandIntensity(input: HexColor): {
  readonly hue: number;
  readonly chroma: number;
  readonly relC: number;
  readonly chromaScale: number;
} {
  const oklch = hexToOklch(input);
  const mc = maxChroma(oklch.l, oklch.h, "srgb");
  const relC = mc > 0.001 ? Math.min(1, oklch.c / mc) : 0;
  const ref = sampleReferenceCurve(oklch.h, oklch.l, oklch.l);
  const chromaScale =
    oklch.c < ACHROMATIC_CHROMA_THRESHOLD
      ? 0
      : Math.min(1, relC / Math.max(0.15, ref.anchorRelC));
  return {
    hue: oklch.h,
    chroma: oklch.c,
    relC,
    chromaScale,
  };
}

export function buildShade(
  number: ShadeNumber,
  hex: HexColor,
  locked: boolean,
  overrideOklch?: Oklch,
): Shade {
  const hsl = hexToHsl(hex);
  const rawOklch = overrideOklch ?? hexToOklch(hex);
  const roundedC = round3(rawOklch.c);

  return {
    number,
    hex,
    hsl: {
      h: Math.round(hsl.h) % 360,
      s: Math.round(hsl.s * 100),
      l: Math.round(hsl.l * 100),
    },
    oklch: {
      l: round3(rawOklch.l),
      c: roundedC,
      h: roundedC < 0.001 ? 0 : Math.round(normalizeHue(rawOklch.h)) % 360,
    },
    contrast: {
      onWhite: round2(wcagContrast(hex, WHITE_HEX)),
      onDark: round2(wcagContrast(hex, DARK_SURFACE_HEX)),
      apcaOnWhite: apcaContrast(hex, WHITE_HEX),
      apcaOnDark: apcaContrast(hex, DARK_SURFACE_HEX),
    },
    locked,
  };
}

function generateOklchPalette(
  input: HexColor,
  lockShade: ShadeNumber | undefined,
  gamut: Gamut,
): Palette {
  const inputOklch = hexToOklch(input);
  const intensity = measureBrandIntensity(input);
  const inputRatio = wcagContrast(input, WHITE_HEX);

  const anchorIndex =
    lockShade !== undefined
      ? SHADE_NUMBERS.indexOf(lockShade)
      : findClosestContrastIndex(inputRatio);

  const contrastRamp = buildMonotonicContrastRamp(inputRatio, anchorIndex, lockShade !== undefined);
  const hueDriftWeight = Math.min(1, intensity.relC / 0.25);

  const shades = SHADE_NUMBERS.map((shadeNumber, index) => {
    if (index === anchorIndex) {
      return buildShade(shadeNumber, input, true);
    }

    const resolved = solveContrastShade({
      targetRatio: contrastRamp[index]!,
      baseHue: inputOklch.h,
      anchorL: inputOklch.l,
      chromaScale: intensity.chromaScale,
      hueDriftWeight,
      gamut,
    });
    return buildShade(shadeNumber, resolved.hex, false, resolved.oklch);
  });

  return {
    input,
    gamut,
    shades,
  };
}

function solveContrastShade(params: {
  readonly targetRatio: number;
  readonly baseHue: number;
  readonly anchorL: number;
  readonly chromaScale: number;
  readonly hueDriftWeight: number;
  readonly gamut: Gamut;
  readonly fixedChroma?: number | undefined;
}): { readonly hex: HexColor; readonly oklch: Oklch } {
  const targetY = Math.max(0, Math.min(1, 1.05 / params.targetRatio - 0.05));
  let low = 0;
  let high = 1;
  let resolvedL = 0.5;
  let resolvedC = 0;
  let resolvedH = params.baseHue;
  let resolvedRelC = 0;

  for (let iter = 0; iter < 22; iter++) {
    const mid = (low + high) / 2;
    const sample = sampleReferenceCurve(params.baseHue, mid, params.anchorL);
    const h = normalizeHue(params.baseHue + sample.hueDelta * params.hueDriftWeight);
    const srgbMax = maxChroma(mid, h, "srgb");
    const c =
      params.fixedChroma !== undefined
        ? Math.min(srgbMax, params.fixedChroma)
        : Math.min(srgbMax, srgbMax * Math.min(1, sample.relC * params.chromaScale));
    const candidateHex = oklchToHex({ l: mid, c, h });

    resolvedL = mid;
    resolvedC = c;
    resolvedH = h;
    resolvedRelC = sample.relC;

    if (relativeLuminance(candidateHex) < targetY) {
      low = mid;
    } else {
      high = mid;
    }
  }

  const hex = oklchToHex({ l: resolvedL, c: resolvedC, h: resolvedH });
  if (params.gamut === "p3") {
    const p3Max = maxChroma(resolvedL, resolvedH, "p3");
    const p3C =
      params.fixedChroma !== undefined
        ? Math.min(p3Max, params.fixedChroma)
        : Math.min(p3Max, p3Max * Math.min(1, resolvedRelC * params.chromaScale));
    return { hex, oklch: { l: resolvedL, c: p3C, h: resolvedH } };
  }

  return { hex, oklch: hexToOklch(hex) };
}

function findClosestContrastIndex(inputRatio: number): number {
  const inputLog = Math.log(inputRatio);
  let bestIndex = 0;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (let i = 0; i < TARGET_CONTRAST_ON_WHITE.length; i++) {
    const diff = Math.abs(Math.log(TARGET_CONTRAST_ON_WHITE[i]!) - inputLog);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIndex = i;
    }
  }

  return bestIndex;
}

function buildMonotonicContrastRamp(
  anchorRatio: number,
  anchorIndex: number,
  isExplicitLock: boolean,
): number[] {
  const prevTarget = anchorIndex > 0 ? TARGET_CONTRAST_ON_WHITE[anchorIndex - 1]! : 0;
  const nextTarget =
    anchorIndex < TARGET_CONTRAST_ON_WHITE.length - 1
      ? TARGET_CONTRAST_ON_WHITE[anchorIndex + 1]!
      : Number.POSITIVE_INFINITY;

  if (!isExplicitLock && anchorRatio > prevTarget && anchorRatio < nextTarget) {
    return TARGET_CONTRAST_ON_WHITE.map((ratio, index) => (index === anchorIndex ? anchorRatio : ratio));
  }

  const origTopLog = Math.log(TARGET_CONTRAST_ON_WHITE[0]);
  const origBottomLog = Math.log(TARGET_CONTRAST_ON_WHITE[TARGET_CONTRAST_ON_WHITE.length - 1]!);
  const origAnchorLog = Math.log(TARGET_CONTRAST_ON_WHITE[anchorIndex]!);
  const anchorLog = Math.log(anchorRatio);
  const topLog = Math.min(origTopLog, anchorLog);
  const bottomLog = Math.max(origBottomLog, anchorLog);

  return TARGET_CONTRAST_ON_WHITE.map((_, index) => {
    if (index === anchorIndex) return anchorRatio;
    if (index < anchorIndex) {
      const span = origAnchorLog - origTopLog;
      const t =
        span > 0
          ? (origAnchorLog - Math.log(TARGET_CONTRAST_ON_WHITE[index]!)) / span
          : (anchorIndex - index) / anchorIndex;
      return Math.exp(anchorLog - t * (anchorLog - topLog));
    }
    const span = origBottomLog - origAnchorLog;
    const tailCount = TARGET_CONTRAST_ON_WHITE.length - 1 - anchorIndex;
    const t =
      span > 0
        ? (Math.log(TARGET_CONTRAST_ON_WHITE[index]!) - origAnchorLog) / span
        : (index - anchorIndex) / tailCount;
    return Math.exp(anchorLog + t * (bottomLog - anchorLog));
  });
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
