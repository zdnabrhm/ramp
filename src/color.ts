export type HexColor = string & { readonly __brand: "HexColor" };

export type Rgb = {
  readonly r: number;
  readonly g: number;
  readonly b: number;
};

export type Hsl = {
  readonly h: number;
  readonly s: number;
  readonly l: number;
};

export type Oklch = {
  readonly l: number;
  readonly c: number;
  readonly h: number;
};

export type Gamut = "srgb" | "p3";

type Vec3 = readonly [number, number, number];
type Mat3 = readonly [Vec3, Vec3, Vec3];

const HEX_PATTERN = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const ACHROMATIC_EPSILON = 1e-7;
const GAMUT_EPSILON = 1e-6;

const RGB_TO_XYZ: Mat3 = [
  [0.4124564390896922, 0.357576077643909, 0.18043748326639894],
  [0.21267285140562253, 0.715152155287818, 0.07217499330655958],
  [0.0193338955823293, 0.11919202588130297, 0.9503040785363679],
];

const XYZ_TO_RGB: Mat3 = [
  [3.2404541621141045, -1.5371385127977166, -0.498531409556016],
  [-0.9692660305051868, 1.8760108454466942, 0.041556017530349834],
  [0.055643430959114726, -0.2040259135167538, 1.0572251882231791],
];

const XYZ_TO_LINEAR_P3: Mat3 = [
  [2.493496911941425, -0.9313836179191239, -0.40271078445071684],
  [-0.8294889695615747, 1.7626640603183463, 0.023624685841943577],
  [0.03584583024378447, -0.07617238926804182, 0.9568845240076872],
];

const XYZ_TO_LMS: Mat3 = [
  [0.819022437996703, 0.3619062600528904, -0.1288737815209879],
  [0.0329836539323885, 0.9292868615863434, 0.0361446663506424],
  [0.0481771893596242, 0.2642395317527308, 0.6335478284694309],
];

const LMS_TO_OKLAB: Mat3 = [
  [0.210454268309314, 0.7936177747023054, -0.0040720430116193],
  [1.9779985324311684, -2.4285922420485799, 0.450593709617411],
  [0.0259040424655478, 0.7827717124575296, -0.8086757549230774],
];

const OKLAB_TO_LMS: Mat3 = [
  [1.0, 0.3963377773761749, 0.2158037573099136],
  [1.0, -0.1055613458156586, -0.0638541728258133],
  [1.0, -0.0894841775298119, -1.2914855480194092],
];

const LMS_TO_XYZ: Mat3 = [
  [1.2268798758459243, -0.5578149944602171, 0.2813910456659647],
  [-0.0405757452148008, 1.112286803280317, -0.0717110580655164],
  [-0.0763729366746601, -0.4214933324022432, 1.5869240198367816],
];

const LAB_XN = 0.95047;
const LAB_YN = 1;
const LAB_ZN = 1.08883;
const LAB_KE = 216 / 24389;
const LAB_KK = 24389 / 27;

export function parseHex(raw: string): HexColor {
  const trimmed = raw.trim();
  const match = HEX_PATTERN.exec(trimmed);
  if (!match) {
    throw new Error(
      `Invalid hex color: "${raw}". Expected 3 or 6 hex digits (e.g. 086839 or #086839).`,
    );
  }
  const digits = match[1]!.toLowerCase();
  if (digits.length === 3) {
    return `#${digits[0]}${digits[0]}${digits[1]}${digits[1]}${digits[2]}${digits[2]}` as HexColor;
  }
  return `#${digits}` as HexColor;
}

export function hexToRgb255(hex: HexColor): Vec3 {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function hexToRgb(hex: HexColor): Rgb {
  const [r, g, b] = hexToRgb255(hex);
  return { r: r / 255, g: g / 255, b: b / 255 };
}

export function rgbToHex(rgb: Rgb): HexColor {
  const toByte = (channel: number) =>
    Math.round(clampUnit(channel) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${toByte(rgb.r)}${toByte(rgb.g)}${toByte(rgb.b)}` as HexColor;
}

export function normalizeHue(hue: number): number {
  if (!Number.isFinite(hue)) return 0;
  const wrapped = hue % 360;
  return wrapped < 0 ? wrapped + 360 : wrapped;
}

export function shortestHueDelta(from: number, to: number): number {
  return ((((to - from) % 360) + 540) % 360) - 180;
}

export function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

export function linearToSrgb(channel: number): number {
  if (channel <= 0.0031308) return 12.92 * channel;
  return 1.055 * channel ** (1 / 2.4) - 0.055;
}

export function rgbToXyz(rgb: Rgb): Vec3 {
  return mulMat3(RGB_TO_XYZ, [srgbToLinear(rgb.r), srgbToLinear(rgb.g), srgbToLinear(rgb.b)]);
}

export function xyzToRgb(xyz: Vec3): Rgb {
  const [r, g, b] = mulMat3(XYZ_TO_RGB, xyz);
  return { r: linearToSrgb(r), g: linearToSrgb(g), b: linearToSrgb(b) };
}

export function xyzToLinearP3(xyz: Vec3): Vec3 {
  return mulMat3(XYZ_TO_LINEAR_P3, xyz);
}

export function xyzToOklab(xyz: Vec3): Vec3 {
  const [l, m, s] = mulMat3(XYZ_TO_LMS, xyz);
  return mulMat3(LMS_TO_OKLAB, [Math.cbrt(l), Math.cbrt(m), Math.cbrt(s)]);
}

export function oklabToXyz(oklab: Vec3): Vec3 {
  const [l, m, s] = mulMat3(OKLAB_TO_LMS, oklab);
  return mulMat3(LMS_TO_XYZ, [l * l * l, m * m * m, s * s * s]);
}

export function oklchToOklab(oklch: Oklch): Vec3 {
  const rad = (normalizeHue(oklch.h) * Math.PI) / 180;
  return [oklch.l, oklch.c * Math.cos(rad), oklch.c * Math.sin(rad)];
}

export function hexToOklch(hex: HexColor): Oklch {
  const rgb = hexToRgb(hex);
  const [l, a, b] = xyzToOklab(rgbToXyz(rgb));
  if (rgb.r === rgb.g && rgb.g === rgb.b) {
    return { l: clampUnit(l), c: 0, h: 0 };
  }
  const c = Math.hypot(a, b);
  if (c < ACHROMATIC_EPSILON) {
    return { l: clampUnit(l), c: 0, h: 0 };
  }
  return {
    l: clampUnit(l),
    c,
    h: normalizeHue((Math.atan2(b, a) * 180) / Math.PI),
  };
}

export function oklchToHex(oklch: Oklch): HexColor {
  const clamped = clampToGamut(oklch, "srgb");
  if (clamped.c < ACHROMATIC_EPSILON) {
    const gray = linearToSrgb(clamped.l * clamped.l * clamped.l);
    return rgbToHex({ r: gray, g: gray, b: gray });
  }
  const xyz = oklabToXyz(oklchToOklab(clamped));
  return rgbToHex(xyzToRgb(xyz));
}

export function isInGamut(oklch: Oklch, gamut: Gamut): boolean {
  const xyz = oklabToXyz(oklchToOklab(oklch));
  const linear = gamut === "p3" ? xyzToLinearP3(xyz) : mulMat3(XYZ_TO_RGB, xyz);
  return linear.every((channel) => channel >= -GAMUT_EPSILON && channel <= 1 + GAMUT_EPSILON);
}

export function maxChroma(l: number, h: number, gamut: Gamut = "srgb"): number {
  if (l <= 0.0005 || l >= 0.9995) return 0;
  const hue = normalizeHue(h);
  let low = 0;
  let high = 0.4;
  for (let i = 0; i < 20; i++) {
    const mid = (low + high) / 2;
    if (isInGamut({ l, c: mid, h: hue }, gamut)) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return low;
}

export function clampToGamut(oklch: Oklch, gamut: Gamut): Oklch {
  const l = clampUnit(oklch.l);
  const h = normalizeHue(oklch.h);
  const c = Math.min(Math.max(0, oklch.c), maxChroma(l, h, gamut));
  return { l, c, h: c < ACHROMATIC_EPSILON ? 0 : h };
}

export function rgbToHsl(rgb: Rgb): Hsl {
  const r = clampUnit(rgb.r);
  const g = clampUnit(rgb.g);
  const b = clampUnit(rgb.b);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;

  if (delta === 0) {
    return { h: 0, s: 0, l };
  }

  const s = l <= 0.5 ? delta / (max + min) : delta / (2 - max - min);
  let h: number;
  if (max === r) {
    h = (g - b) / delta;
  } else if (max === g) {
    h = 2 + (b - r) / delta;
  } else {
    h = 4 + (r - g) / delta;
  }

  return { h: normalizeHue(h * 60), s, l };
}

export function hslToRgb(hsl: Hsl): Rgb {
  const h = normalizeHue(hsl.h);
  const s = hsl.s;
  const l = hsl.l;

  if (s === 0) {
    return { r: l, g: l, b: l };
  }

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hNorm = h / 360;

  return {
    r: hueToChannel(p, q, hNorm + 1 / 3),
    g: hueToChannel(p, q, hNorm),
    b: hueToChannel(p, q, hNorm - 1 / 3),
  };
}

export function hexToHsl(hex: HexColor): Hsl {
  return rgbToHsl(hexToRgb(hex));
}

export function hslToHex(hsl: Hsl): HexColor {
  return rgbToHex(hslToRgb(hsl));
}

export function relativeLuminance(hex: HexColor): number {
  const rgb = hexToRgb(hex);
  return (
    0.2126 * srgbToLinear(rgb.r) +
    0.7152 * srgbToLinear(rgb.g) +
    0.0722 * srgbToLinear(rgb.b)
  );
}

export function wcagContrast(a: HexColor, b: HexColor): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

export function apcaContrast(text: HexColor, bg: HexColor): number {
  const toY = (hex: HexColor) => {
    const rgb = hexToRgb(hex);
    const y = 0.2126729 * rgb.r ** 2.4 + 0.7151522 * rgb.g ** 2.4 + 0.072175 * rgb.b ** 2.4;
    return y > 0.022 ? y : y + (0.022 - y) ** 1.414;
  };

  const txtY = toY(text);
  const bgY = toY(bg);

  if (Math.abs(bgY - txtY) < 0.0005) return 0;

  let output: number;
  if (bgY > txtY) {
    const sapc = (bgY ** 0.56 - txtY ** 0.57) * 1.14;
    output = sapc < 0.1 ? 0 : sapc - 0.027;
  } else {
    const sapc = (bgY ** 0.65 - txtY ** 0.62) * 1.14;
    output = sapc > -0.1 ? 0 : sapc + 0.027;
  }

  return Math.round(output * 1000) / 10;
}

export function deltaECmc(a: HexColor, b: HexColor): number {
  const [l1, a1, b1] = hexToLab(a);
  const [l2, a2, b2] = hexToLab(b);

  const c1 = Math.hypot(a1, b1);
  const c2 = Math.hypot(a2, b2);
  const sl = l1 < 16 ? 0.511 : (0.040975 * l1) / (1 + 0.01765 * l1);
  const sc = (0.0638 * c1) / (1 + 0.0131 * c1) + 0.638;
  const h1 = c1 < 1e-6 ? 0 : normalizeHue((Math.atan2(b1, a1) * 180) / Math.PI);
  const t =
    h1 >= 164 && h1 <= 345
      ? 0.56 + Math.abs(0.2 * Math.cos(((h1 + 168) * Math.PI) / 180))
      : 0.36 + Math.abs(0.4 * Math.cos(((h1 + 35) * Math.PI) / 180));
  const c4 = c1 ** 4;
  const f = Math.sqrt(c4 / (c4 + 1900));
  const sh = sc * (f * t + 1 - f);

  const dL = l1 - l2;
  const dC = c1 - c2;
  const dA = a1 - a2;
  const dB = b1 - b2;
  const dH2 = dA * dA + dB * dB - dC * dC;

  const v1 = dL / sl;
  const v2 = dC / sc;
  return Math.sqrt(Math.max(0, v1 * v1 + v2 * v2 + dH2 / (sh * sh)));
}

function hexToLab(hex: HexColor): Vec3 {
  const [x, y, z] = rgbToXyz(hexToRgb(hex));
  const f = (value: number) =>
    value > LAB_KE ? Math.cbrt(value) : (LAB_KK * value + 16) / 116;
  const fx = f(x / LAB_XN);
  const fy = f(y / LAB_YN);
  const fz = f(z / LAB_ZN);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function hueToChannel(p: number, q: number, tRaw: number): number {
  let t = tRaw;
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

function mulMat3(matrix: Mat3, vector: Vec3): Vec3 {
  return [
    matrix[0][0] * vector[0] + matrix[0][1] * vector[1] + matrix[0][2] * vector[2],
    matrix[1][0] * vector[0] + matrix[1][1] * vector[1] + matrix[1][2] * vector[2],
    matrix[2][0] * vector[0] + matrix[2][1] * vector[1] + matrix[2][2] * vector[2],
  ];
}

function clampUnit(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}
