import {
  hexToOklch,
  maxChroma,
  normalizeHue,
  parseHex,
  shortestHueDelta,
} from "./color.ts";

export const SHADE_NUMBERS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;

export type ShadeNumber = (typeof SHADE_NUMBERS)[number];

export type ReferenceShade = {
  readonly number: ShadeNumber;
  readonly hex: string;
};

export type ReferenceFamily = {
  readonly name: string;
  readonly shades: readonly ReferenceShade[];
};

export type ReferenceCurveSample = {
  readonly hueDelta: number;
  readonly relC: number;
  readonly anchorRelC: number;
};

type CurvePoint = {
  readonly l: number;
  readonly h: number;
  readonly relC: number;
};

type FamilyProfile = {
  readonly midH: number;
  readonly points: readonly CurvePoint[];
};

export const REFERENCE_FAMILIES: readonly ReferenceFamily[] = [
  { name: "Red", shades: [{ number: 50, hex: "#fef2f2" }, { number: 100, hex: "#fee2e2" }, { number: 200, hex: "#fecaca" }, { number: 300, hex: "#fca5a5" }, { number: 400, hex: "#f87171" }, { number: 500, hex: "#ef4444" }, { number: 600, hex: "#dc2626" }, { number: 700, hex: "#b91c1c" }, { number: 800, hex: "#991b1b" }, { number: 900, hex: "#7f1d1d" }, { number: 950, hex: "#450a0a" }] },
  { name: "Orange", shades: [{ number: 50, hex: "#fff7ed" }, { number: 100, hex: "#ffedd5" }, { number: 200, hex: "#fed7aa" }, { number: 300, hex: "#fdba74" }, { number: 400, hex: "#fb923c" }, { number: 500, hex: "#f97316" }, { number: 600, hex: "#ea580c" }, { number: 700, hex: "#c2410c" }, { number: 800, hex: "#9a3412" }, { number: 900, hex: "#7c2d12" }, { number: 950, hex: "#431407" }] },
  { name: "Amber", shades: [{ number: 50, hex: "#fffbeb" }, { number: 100, hex: "#fef3c7" }, { number: 200, hex: "#fde68a" }, { number: 300, hex: "#fcd34d" }, { number: 400, hex: "#fbbf24" }, { number: 500, hex: "#f59e0b" }, { number: 600, hex: "#d97706" }, { number: 700, hex: "#b45309" }, { number: 800, hex: "#92400e" }, { number: 900, hex: "#78350f" }, { number: 950, hex: "#451a03" }] },
  { name: "Yellow", shades: [{ number: 50, hex: "#fefce8" }, { number: 100, hex: "#fef9c3" }, { number: 200, hex: "#fef08a" }, { number: 300, hex: "#fde047" }, { number: 400, hex: "#facc15" }, { number: 500, hex: "#eab308" }, { number: 600, hex: "#ca8a04" }, { number: 700, hex: "#a16207" }, { number: 800, hex: "#854d0e" }, { number: 900, hex: "#713f12" }, { number: 950, hex: "#422006" }] },
  { name: "Lime", shades: [{ number: 50, hex: "#f7fee7" }, { number: 100, hex: "#ecfccb" }, { number: 200, hex: "#d9f99d" }, { number: 300, hex: "#bef264" }, { number: 400, hex: "#a3e635" }, { number: 500, hex: "#84cc16" }, { number: 600, hex: "#65a30d" }, { number: 700, hex: "#4d7c0f" }, { number: 800, hex: "#3f6212" }, { number: 900, hex: "#365314" }, { number: 950, hex: "#1a2e05" }] },
  { name: "Green", shades: [{ number: 50, hex: "#f0fdf4" }, { number: 100, hex: "#dcfce7" }, { number: 200, hex: "#bbf7d0" }, { number: 300, hex: "#86efac" }, { number: 400, hex: "#4ade80" }, { number: 500, hex: "#22c55e" }, { number: 600, hex: "#16a34a" }, { number: 700, hex: "#15803d" }, { number: 800, hex: "#166534" }, { number: 900, hex: "#14532d" }, { number: 950, hex: "#052e16" }] },
  { name: "Emerald", shades: [{ number: 50, hex: "#ecfdf5" }, { number: 100, hex: "#d1fae5" }, { number: 200, hex: "#a7f3d0" }, { number: 300, hex: "#6ee7b7" }, { number: 400, hex: "#34d399" }, { number: 500, hex: "#10b981" }, { number: 600, hex: "#059669" }, { number: 700, hex: "#047857" }, { number: 800, hex: "#065f46" }, { number: 900, hex: "#064e3b" }, { number: 950, hex: "#022c22" }] },
  { name: "Teal", shades: [{ number: 50, hex: "#f0fdfa" }, { number: 100, hex: "#ccfbf1" }, { number: 200, hex: "#99f6e4" }, { number: 300, hex: "#5eead4" }, { number: 400, hex: "#2dd4bf" }, { number: 500, hex: "#14b8a6" }, { number: 600, hex: "#0d9488" }, { number: 700, hex: "#0f766e" }, { number: 800, hex: "#115e59" }, { number: 900, hex: "#134e4a" }, { number: 950, hex: "#042f2e" }] },
  { name: "Cyan", shades: [{ number: 50, hex: "#ecfeff" }, { number: 100, hex: "#cffafe" }, { number: 200, hex: "#a5f3fc" }, { number: 300, hex: "#67e8f9" }, { number: 400, hex: "#22d3ee" }, { number: 500, hex: "#06b6d4" }, { number: 600, hex: "#0891b2" }, { number: 700, hex: "#0e7490" }, { number: 800, hex: "#155e75" }, { number: 900, hex: "#164e63" }, { number: 950, hex: "#083344" }] },
  { name: "Sky", shades: [{ number: 50, hex: "#f0f9ff" }, { number: 100, hex: "#e0f2fe" }, { number: 200, hex: "#bae6fd" }, { number: 300, hex: "#7dd3fc" }, { number: 400, hex: "#38bdf8" }, { number: 500, hex: "#0ea5e9" }, { number: 600, hex: "#0284c7" }, { number: 700, hex: "#0369a1" }, { number: 800, hex: "#075985" }, { number: 900, hex: "#0c4a6e" }, { number: 950, hex: "#082f49" }] },
  { name: "Blue", shades: [{ number: 50, hex: "#eff6ff" }, { number: 100, hex: "#dbeafe" }, { number: 200, hex: "#bfdbfe" }, { number: 300, hex: "#93c5fd" }, { number: 400, hex: "#60a5fa" }, { number: 500, hex: "#3b82f6" }, { number: 600, hex: "#2563eb" }, { number: 700, hex: "#1d4ed8" }, { number: 800, hex: "#1e40af" }, { number: 900, hex: "#1e3a8a" }, { number: 950, hex: "#172554" }] },
  { name: "Indigo", shades: [{ number: 50, hex: "#eef2ff" }, { number: 100, hex: "#e0e7ff" }, { number: 200, hex: "#c7d2fe" }, { number: 300, hex: "#a5b4fc" }, { number: 400, hex: "#818cf8" }, { number: 500, hex: "#6366f1" }, { number: 600, hex: "#4f46e5" }, { number: 700, hex: "#4338ca" }, { number: 800, hex: "#3730a3" }, { number: 900, hex: "#312e81" }, { number: 950, hex: "#1e1b4b" }] },
  { name: "Violet", shades: [{ number: 50, hex: "#f5f3ff" }, { number: 100, hex: "#ede9fe" }, { number: 200, hex: "#ddd6fe" }, { number: 300, hex: "#c4b5fd" }, { number: 400, hex: "#a78bfa" }, { number: 500, hex: "#8b5cf6" }, { number: 600, hex: "#7c3aed" }, { number: 700, hex: "#6d28d9" }, { number: 800, hex: "#5b21b6" }, { number: 900, hex: "#4c1d95" }, { number: 950, hex: "#2e1065" }] },
  { name: "Purple", shades: [{ number: 50, hex: "#faf5ff" }, { number: 100, hex: "#f3e8ff" }, { number: 200, hex: "#e9d5ff" }, { number: 300, hex: "#d8b4fe" }, { number: 400, hex: "#c084fc" }, { number: 500, hex: "#a855f7" }, { number: 600, hex: "#9333ea" }, { number: 700, hex: "#7e22ce" }, { number: 800, hex: "#6b21a8" }, { number: 900, hex: "#581c87" }, { number: 950, hex: "#3b0764" }] },
  { name: "Fuchsia", shades: [{ number: 50, hex: "#fdf4ff" }, { number: 100, hex: "#fae8ff" }, { number: 200, hex: "#f5d0fe" }, { number: 300, hex: "#f0abfc" }, { number: 400, hex: "#e879f9" }, { number: 500, hex: "#d946ef" }, { number: 600, hex: "#c026d3" }, { number: 700, hex: "#a21caf" }, { number: 800, hex: "#86198f" }, { number: 900, hex: "#701a75" }, { number: 950, hex: "#4a044e" }] },
  { name: "Pink", shades: [{ number: 50, hex: "#fdf2f8" }, { number: 100, hex: "#fce7f3" }, { number: 200, hex: "#fbcfe8" }, { number: 300, hex: "#f9a8d4" }, { number: 400, hex: "#f472b6" }, { number: 500, hex: "#ec4899" }, { number: 600, hex: "#db2777" }, { number: 700, hex: "#be185d" }, { number: 800, hex: "#9d174d" }, { number: 900, hex: "#831843" }, { number: 950, hex: "#500724" }] },
  { name: "Rose", shades: [{ number: 50, hex: "#fff1f2" }, { number: 100, hex: "#ffe4e6" }, { number: 200, hex: "#fecdd3" }, { number: 300, hex: "#fda4af" }, { number: 400, hex: "#fb7185" }, { number: 500, hex: "#f43f5e" }, { number: 600, hex: "#e11d48" }, { number: 700, hex: "#be123c" }, { number: 800, hex: "#9f1239" }, { number: 900, hex: "#881337" }, { number: 950, hex: "#4c0519" }] },
] as const;

let cachedProfiles: readonly FamilyProfile[] | undefined;

export function sampleReferenceCurve(
  hue: number,
  targetL: number,
  anchorL: number,
): ReferenceCurveSample {
  const profiles = getFamilyProfiles();
  const normalizedHue = normalizeHue(hue);

  let prev = profiles[profiles.length - 1]!;
  let next = profiles[0]!;
  for (let i = 0; i < profiles.length; i++) {
    const candidate = profiles[i]!;
    if (candidate.midH >= normalizedHue) {
      next = candidate;
      prev = profiles[(i - 1 + profiles.length) % profiles.length]!;
      break;
    }
  }

  const span = normalizeHue(next.midH - prev.midH) || 360;
  const weight = normalizeHue(normalizedHue - prev.midH) / span;

  const prevAtTarget = sampleProfile(prev, targetL);
  const prevAtAnchor = sampleProfile(prev, anchorL);
  const nextAtTarget = sampleProfile(next, targetL);
  const nextAtAnchor = sampleProfile(next, anchorL);

  const prevDelta = shortestHueDelta(prevAtAnchor.h, prevAtTarget.h);
  const nextDelta = shortestHueDelta(nextAtAnchor.h, nextAtTarget.h);

  return {
    hueDelta: prevDelta + weight * (nextDelta - prevDelta),
    relC: prevAtTarget.relC + weight * (nextAtTarget.relC - prevAtTarget.relC),
    anchorRelC: prevAtAnchor.relC + weight * (nextAtAnchor.relC - prevAtAnchor.relC),
  };
}

function getFamilyProfiles(): readonly FamilyProfile[] {
  if (cachedProfiles) return cachedProfiles;

  cachedProfiles = REFERENCE_FAMILIES.map((family) => {
    const points = family.shades.map((shade) => {
      const oklch = hexToOklch(parseHex(shade.hex));
      const mc = maxChroma(oklch.l, oklch.h, "srgb");
      return {
        l: oklch.l,
        h: oklch.h,
        relC: mc > 0.001 ? Math.min(1, oklch.c / mc) : 0,
      };
    });
    return {
      midH: points[5]!.h,
      points,
    };
  }).sort((a, b) => a.midH - b.midH);

  return cachedProfiles;
}

function sampleProfile(profile: FamilyProfile, l: number): { readonly h: number; readonly relC: number } {
  const { points } = profile;
  const lightest = points[0]!;
  if (l >= lightest.l) return { h: lightest.h, relC: lightest.relC };

  const darkest = points[points.length - 1]!;
  if (l <= darkest.l) return { h: darkest.h, relC: darkest.relC };

  for (let i = 0; i < points.length - 1; i++) {
    const high = points[i]!;
    const low = points[i + 1]!;
    if (l <= high.l && l >= low.l) {
      const span = high.l - low.l;
      const t = span > 0 ? (high.l - l) / span : 0;
      return {
        h: normalizeHue(high.h + t * shortestHueDelta(high.h, low.h)),
        relC: high.relC + t * (low.relC - high.relC),
      };
    }
  }

  const mid = points[5]!;
  return { h: mid.h, relC: mid.relC };
}
