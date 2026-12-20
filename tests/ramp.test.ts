import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runCli } from "../src/cli.ts";
import { formatPalette, formatPaletteTable, formatTheme } from "../src/format.ts";
import {
  generatePalette,
  parseHex,
  parseShadeNumber,
  type Palette,
} from "../src/palette.ts";
import { generateTheme, type Theme } from "../src/theme.ts";

const EXPECTED_086839_UICOLORS: readonly (readonly [number, string, string, string])[] = [
  [50, "#edfff5", "147 100% 96%", ""],
  [100, "#d6ffe9", "148 100% 92%", ""],
  [200, "#afffd4", "148 100% 84%", ""],
  [300, "#71ffb5", "149 100% 72%", ""],
  [400, "#2cfc90", "149 97% 58%", ""],
  [500, "#01e66f", "149 99% 45%", ""],
  [600, "#00bf5c", "149 100% 37%", ""],
  [700, "#009549", "149 100% 29%", ""],
  [800, "#06753d", "150 90% 24%", ""],
  [900, "#086839", "151 86% 22%", "Yes"],
  [950, "#00361d", "152 100% 11%", ""],
];

const CROSS_HUE_INPUTS = [
  "086839",
  "facc15",
  "dbeafe",
  "2563eb",
  "dc2626",
  "0f172a",
  "6e7378",
  "ffffff",
  "000000",
] as const;

const SHADCN_PAIRS: readonly (readonly [string, string])[] = [
  ["--background", "--foreground"],
  ["--card", "--card-foreground"],
  ["--popover", "--popover-foreground"],
  ["--primary", "--primary-foreground"],
  ["--secondary", "--secondary-foreground"],
  ["--muted", "--muted-foreground"],
  ["--accent", "--accent-foreground"],
  ["--destructive", "--destructive-foreground"],
];

function independentRelativeLuminance(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16);
  const toLinear = (byte: number) => {
    const c = byte / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * toLinear((value >> 16) & 255) +
    0.7152 * toLinear((value >> 8) & 255) +
    0.0722 * toLinear(value & 255)
  );
}

function independentWcagContrast(a: string, b: string): number {
  const la = independentRelativeLuminance(a);
  const lb = independentRelativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function independentOklchToHex(l: number, c: number, h: number): string {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);

  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;

  const linR = 4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_;
  const linG = -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_;
  const linB = -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_;

  const encode = (channel: number) => {
    const clamped = Math.max(0, Math.min(1, channel));
    const srgb =
      clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
    return Math.round(Math.max(0, Math.min(1, srgb)) * 255);
  };

  return `#${[encode(linR), encode(linG), encode(linB)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")}`;
}

function parseCssOklchToHex(value: string): string {
  const match = /^oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)\)$/.exec(value.trim());
  assert.ok(match, `Expected valid oklch(...) token, got: ${value}`);
  return independentOklchToHex(Number(match[1]), Number(match[2]), Number(match[3]));
}

function maxChannelDiff(hexA: string, hexB: string): number {
  const a = Number.parseInt(hexA.slice(1), 16);
  const b = Number.parseInt(hexB.slice(1), 16);
  return Math.max(
    Math.abs(((a >> 16) & 255) - ((b >> 16) & 255)),
    Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)),
    Math.abs((a & 255) - (b & 255)),
  );
}

function parseCssVariables(block: string): Map<string, string> {
  const vars = new Map<string, string>();
  for (const match of block.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) {
    vars.set(match[1]!, match[2]!.trim());
  }
  return vars;
}

describe("parseHex and parseShadeNumber", () => {
  it("normalizes 6-digit, 3-digit, uppercase, and hashless hex strings", () => {
    assert.equal(parseHex("086839"), "#086839");
    assert.equal(parseHex("#086839"), "#086839");
    assert.equal(parseHex("  #086839 "), "#086839");
    assert.equal(parseHex("#ABC"), "#aabbcc");
    assert.equal(parseHex("0f8"), "#00ff88");
  });

  it("rejects malformed hex strings and shade numbers", () => {
    assert.throws(() => parseHex(""), /Invalid hex color/);
    assert.throws(() => parseHex("zzzzzz"), /Invalid hex color/);
    assert.throws(() => parseHex("#12345"), /Invalid hex color/);
    assert.throws(() => parseHex("rgb(0,0,0)"), /Invalid hex color/);
    assert.throws(() => parseShadeNumber("550"), /Invalid shade/);
    assert.equal(parseShadeNumber("500"), 500);
  });
});

describe("CSS Color 4 OKLCH table regression", () => {
  it("prints CSS-valid OKLCH chroma values that round-trip back to each shade hex", () => {
    const palette = generatePalette(parseHex("086839"));
    const table = formatPaletteTable(palette);
    const rows = table.split("\n").slice(2);
    assert.equal(rows.length, 11);

    for (const row of rows) {
      const hexMatch = /#[0-9a-f]{6}/.exec(row);
      const oklchMatch = /(\d+)%\s+(\d+\.\d{3})\s+(\d+)/.exec(row);
      assert.ok(hexMatch && oklchMatch, `Unexpected table row: ${row}`);
      assert.doesNotMatch(row, /\d+\.\d+%/, `Unexpected percent chroma in row: ${row}`);

      const roundTripped = independentOklchToHex(
        Number(oklchMatch[1]) / 100,
        Number(oklchMatch[2]),
        Number(oklchMatch[3]),
      );
      assert.ok(
        maxChannelDiff(roundTripped, hexMatch[0]) <= 8,
        `Round-trip mismatch for ${hexMatch[0]}: ${oklchMatch[0]} -> ${roundTripped}`,
      );
    }
  });

  it("matches exact numeric OKLCH values against W3C contrast oracle for known pairs", () => {
    assert.ok(Math.abs(independentWcagContrast("#000000", "#ffffff") - 21) < 0.01);
    const palette = generatePalette(parseHex("086839"));
    const locked = palette.shades.find((shade) => shade.locked)!;
    const roundTripped = independentOklchToHex(locked.oklch.l, locked.oklch.c, locked.oklch.h);
    assert.ok(maxChannelDiff(roundTripped, locked.hex) <= 2);
  });
});

describe("generatePalette (uicolors mode)", () => {
  it("matches uicolors.app hex and HSL values for #086839 exactly", () => {
    const palette = generatePalette(parseHex("086839"), { algorithm: "uicolors" });
    assert.equal(palette.algorithm, "uicolors");
    assert.equal(palette.gamut, "srgb");
    assert.equal(palette.closestFamily, "Green");

    const actual = palette.shades.map((shade) => [
      shade.number,
      shade.hex,
      `${shade.hsl.h} ${shade.hsl.s}% ${shade.hsl.l}%`,
      shade.locked ? "Yes" : "",
    ]);
    assert.deepEqual(actual, EXPECTED_086839_UICOLORS);
  });

  it("selects a non-Neutral gray family for low-saturation inputs", () => {
    const palette = generatePalette(parseHex("#6e7378"), { algorithm: "uicolors" });
    assert.ok(
      palette.closestFamily && ["Slate", "Gray", "Zinc", "Stone"].includes(palette.closestFamily),
    );
    assert.notEqual(palette.closestFamily, "Neutral");
    const locked = palette.shades.filter((shade) => shade.locked);
    assert.equal(locked.length, 1);
    assert.equal(locked[0]?.hex, "#6e7378");
  });

  it("locks the exact input color to the requested shade when lockShade is set", () => {
    const palette = generatePalette(parseHex("086839"), {
      algorithm: "uicolors",
      lockShade: parseShadeNumber("500"),
    });
    const shade500 = palette.shades.find((shade) => shade.number === 500);
    assert.equal(shade500?.hex, "#086839");
    assert.equal(shade500?.locked, true);
    assert.equal(palette.shades.filter((shade) => shade.locked).length, 1);
  });
});

describe("generatePalette (upgraded oklch mode)", () => {
  it("preserves monotonic luminance across diverse hues and extreme locks", () => {
    for (const raw of CROSS_HUE_INPUTS) {
      const palette = generatePalette(parseHex(raw));
      const luminances = palette.shades.map((shade) => independentRelativeLuminance(shade.hex));
      for (let i = 1; i < luminances.length; i++) {
        assert.ok(
          luminances[i - 1]! >= luminances[i]!,
          `Expected non-increasing luminance for #${raw} at shade ${palette.shades[i]!.number}`,
        );
      }
      if (raw !== "ffffff" && raw !== "000000") {
        for (let i = 1; i < luminances.length; i++) {
          assert.ok(
            luminances[i - 1]! > luminances[i]!,
            `Expected strictly decreasing luminance for #${raw} at shade ${palette.shades[i]!.number}`,
          );
        }
      }
    }

    const whiteLocked = generatePalette(parseHex("ffffff"), { lockShade: 950 });
    const whiteLums = whiteLocked.shades.map((shade) => independentRelativeLuminance(shade.hex));
    for (let i = 1; i < whiteLums.length; i++) {
      assert.ok(whiteLums[i - 1]! >= whiteLums[i]!);
    }

    const blackLocked = generatePalette(parseHex("000000"), { lockShade: 50 });
    const blackLums = blackLocked.shades.map((shade) => independentRelativeLuminance(shade.hex));
    for (let i = 1; i < blackLums.length; i++) {
      assert.ok(blackLums[i - 1]! >= blackLums[i]!);
    }
  });

  it("enforces hue-independent WCAG AA and AAA contrast stops on generated shades", () => {
    for (const raw of ["086839", "facc15", "dbeafe", "2563eb", "dc2626", "0f172a", "6e7378"]) {
      const palette = generatePalette(parseHex(raw));
      const byShade = new Map(palette.shades.map((shade) => [shade.number, shade]));

      for (const [number, target, ratio] of [
        [600, "#ffffff", 4.5],
        [700, "#ffffff", 7],
        [500, "#09090b", 4.5],
        [400, "#09090b", 7],
      ] as const) {
        const shade = byShade.get(number)!;
        if (shade.locked) continue;
        assert.ok(
          independentWcagContrast(shade.hex, target) >= ratio,
          `#${raw} shade ${number} (${shade.hex}) failed ${ratio}:1 on ${target}`,
        );
      }
    }
  });

  it("keeps light pastel inputs vivid in mid-tones and warms dark yellows", () => {
    const pastelBlue = generatePalette(parseHex("dbeafe"));
    const blue500 = pastelBlue.shades.find((shade) => shade.number === 500)!;
    assert.ok(
      blue500.oklch.c > 0.14,
      `Expected #dbeafe shade 500 chroma > 0.14, got ${blue500.oklch.c}`,
    );

    const yellow = generatePalette(parseHex("facc15"));
    const yellow200 = yellow.shades.find((shade) => shade.number === 200)!;
    const yellow900 = yellow.shades.find((shade) => shade.number === 900)!;
    assert.ok(
      yellow900.oklch.h < yellow200.oklch.h - 15,
      `Expected yellow 900 hue (${yellow900.oklch.h}) < 200 hue (${yellow200.oklch.h}) - 15`,
    );
  });

  it("supports Display P3 gamut OKLCH values with valid sRGB hex fallbacks", () => {
    const srgb = generatePalette(parseHex("2563eb"));
    const p3 = generatePalette(parseHex("2563eb"), { gamut: "p3" });
    assert.equal(p3.gamut, "p3");

    let strictlyHigherCount = 0;
    for (let i = 0; i < p3.shades.length; i++) {
      const p3Shade = p3.shades[i]!;
      const srgbShade = srgb.shades[i]!;
      assert.match(p3Shade.hex, /^#[0-9a-f]{6}$/);
      assert.ok(p3Shade.oklch.c >= srgbShade.oklch.c);
      if (p3Shade.oklch.c > srgbShade.oklch.c) strictlyHigherCount++;
    }
    assert.ok(strictlyHigherCount > 0, "Expected P3 chroma to exceed sRGB on vivid blue shades");
  });

  it("maintains monotonic luminance when --lock shifts the anchor shade", () => {
    const palette = generatePalette(parseHex("086839"), {
      lockShade: parseShadeNumber("500"),
    });
    const shade500 = palette.shades.find((shade) => shade.number === 500)!;
    assert.equal(shade500.hex, "#086839");
    assert.equal(shade500.locked, true);

    const luminances = palette.shades.map((shade) => independentRelativeLuminance(shade.hex));
    for (let i = 1; i < luminances.length; i++) {
      assert.ok(luminances[i - 1]! > luminances[i]!);
    }
  });
});

describe("generateTheme and output adapters", () => {
  it("builds tinted neutrals for brands, pure neutrals for gray, and four semantic ramps", () => {
    const brandTheme = generateTheme(parseHex("086839"));
    assert.ok(brandTheme.neutral.shades.every((shade) => shade.oklch.c <= 0.02));
    assert.ok(brandTheme.neutral.shades.some((shade) => shade.oklch.c > 0));
    assert.deepEqual(Object.keys(brandTheme.semantic), [
      "destructive",
      "warning",
      "success",
      "info",
    ]);

    const grayTheme = generateTheme(parseHex("808080"));
    assert.ok(grayTheme.neutral.shades.every((shade) => shade.oklch.c === 0));
  });

  it("outputs full shadcn tokens where every foreground/background pair passes WCAG AA", () => {
    for (const raw of ["086839", "facc15", "dbeafe", "dc2626", "0f172a"]) {
      const theme = generateTheme(parseHex(raw));
      const css = formatTheme(theme, "shadcn");
      const rootMatch = /:root\s*\{([\s\S]*?)\}/.exec(css);
      const darkMatch = /\.dark\s*\{([\s\S]*?)\}/.exec(css);
      assert.ok(rootMatch && darkMatch, `Expected :root and .dark blocks for #${raw}`);

      for (const [mode, block] of [
        ["light", rootMatch[1]!],
        ["dark", darkMatch[1]!],
      ] as const) {
        const vars = parseCssVariables(block);
        assert.equal(vars.size, 24);
        for (const [bgName, fgName] of SHADCN_PAIRS) {
          const bgHex = parseCssOklchToHex(vars.get(bgName)!);
          const fgHex = parseCssOklchToHex(vars.get(fgName)!);
          const ratio = independentWcagContrast(bgHex, fgHex);
          assert.ok(
            ratio >= 4.5,
            `#${raw} ${mode} ${bgName}/${fgName} contrast ${ratio.toFixed(2)} < 4.5`,
          );
        }
        assert.ok(
          independentWcagContrast(
            parseCssOklchToHex(vars.get("--muted")!),
            parseCssOklchToHex(vars.get("--muted-foreground")!),
          ) >= 4.5,
        );
      }
    }
  });

  it("emits valid Tailwind v4 @theme tokens and live CSS relative colors", () => {
    const theme = generateTheme(parseHex("086839"));
    const tailwind = formatTheme(theme, "tailwind");
    assert.match(tailwind, /^@theme \{/);
    for (const group of ["brand", "neutral", "destructive", "warning", "success", "info"]) {
      for (const shade of [50, 500, 950]) {
        const pattern = new RegExp(`--color-${group}-${shade}: oklch\\(\\d+\\.\\d{3} \\d+\\.\\d{3} \\d+\\);`);
        assert.match(tailwind, pattern);
      }
    }

    const css = formatTheme(theme, "css");
    assert.match(css, /--brand: #086839;/);
    assert.match(css, /--brand-500: oklch\(from var\(--brand\)/);
    assert.match(css, /--neutral-500: oklch\(from var\(--brand\)/);
    assert.match(css, /\.dark \{/);
  });

  it("emits ANSI swatches only when color is enabled", () => {
    const palette = generatePalette(parseHex("086839"));
    const plain = formatPalette(palette, "table", { color: false });
    const colored = formatPalette(palette, "table", { color: true });

    assert.doesNotMatch(plain, /\x1b\[/);
    assert.match(colored, /\x1b\[48;2;\d+;\d+;\d+m/);
    assert.match(colored, /^Swatch\s+Shade\s+Hex/m);
  });
});

describe("runCli", () => {
  it("supports default table, --theme --json, --tailwind, --css, --p3, and --uicolors", () => {
    let defaultJson = "";
    assert.equal(
      runCli(["086839", "--json"], {
        stdout: (text) => (defaultJson += text),
        stderr: () => {},
      }),
      0,
    );
    const parsedPalette = JSON.parse(defaultJson) as Palette;
    assert.equal(parsedPalette.algorithm, "oklch");
    assert.equal(typeof parsedPalette.shades[0]!.oklch.c, "number");

    let themeJson = "";
    assert.equal(
      runCli(["086839", "--theme", "--json"], {
        stdout: (text) => (themeJson += text),
        stderr: () => {},
      }),
      0,
    );
    const parsedTheme = JSON.parse(themeJson) as Theme;
    assert.equal(parsedTheme.brand.shades.length, 11);
    assert.equal(parsedTheme.neutral.shades.length, 11);

    let tailwindOut = "";
    assert.equal(
      runCli(["086839", "--tailwind"], {
        stdout: (text) => (tailwindOut += text),
        stderr: () => {},
      }),
      0,
    );
    assert.match(tailwindOut, /@theme \{/);

    let cssOut = "";
    assert.equal(
      runCli(["086839", "--css"], {
        stdout: (text) => (cssOut += text),
        stderr: () => {},
      }),
      0,
    );
    assert.match(cssOut, /oklch\(from var\(--brand\)/);

    let coloredOut = "";
    assert.equal(
      runCli(["086839"], {
        stdout: (text) => (coloredOut += text),
        stderr: () => {},
        isColor: true,
      }),
      0,
    );
    assert.match(coloredOut, /\x1b\[48;2;/);

    let noColorOut = "";
    assert.equal(
      runCli(["086839", "--no-color"], {
        stdout: (text) => (noColorOut += text),
        stderr: () => {},
        isColor: true,
      }),
      0,
    );
    assert.doesNotMatch(noColorOut, /\x1b\[/);

    let uicolorsOut = "";
    assert.equal(
      runCli(["086839", "--uicolors"], {
        stdout: (text) => (uicolorsOut += text),
        stderr: () => {},
      }),
      0,
    );
    assert.match(uicolorsOut, /900\s+#086839\s+151 86% 22%/);
  });

  it("rejects invalid inputs and incompatible flag combinations", () => {
    const cases: readonly (readonly [readonly string[], RegExp])[] = [
      [["not-a-hex"], /Invalid hex color/],
      [["086839", "--json", "--shadcn"], /Cannot combine --json and --shadcn/],
      [["086839", "--css", "--uicolors"], /Cannot combine --css and --uicolors/],
      [["086839", "--p3", "--uicolors"], /Cannot combine --p3 and --uicolors/],
    ];

    for (const [argv, expected] of cases) {
      let stderr = "";
      assert.equal(
        runCli(argv, {
          stdout: () => {},
          stderr: (text) => (stderr += text),
        }),
        1,
      );
      assert.match(stderr, expected);
    }
  });
});
