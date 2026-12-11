import assert from "node:assert/strict";
import { describe, it } from "node:test";
import chroma from "chroma-js";
import { runCli } from "../dist/cli.js";
import { formatPalette, formatPaletteTable } from "../dist/format.js";
import { generatePalette, parseHex, parseShadeNumber, type Palette } from "../dist/palette.js";

const EXPECTED_086839_TABLE = [
  "Shade  Hex      HSL           OKLCH          Locked",
  "-----  -------  ------------  -------------  ------",
  "50     #edfff5  147 100% 96%  98% 2.3% 162",
  "100    #d6ffe9  148 100% 92%  97% 5.1% 162",
  "200    #afffd4  148 100% 84%  94% 9.8% 160",
  "300    #71ffb5  149 100% 72%  90% 16.2% 158",
  "400    #2cfc90  149 97% 58%   87% 21.3% 154",
  "500    #01e66f  149 99% 45%   81% 22.0% 151",
  "600    #00bf5c  149 100% 37%  70% 19.1% 151",
  "700    #009549  149 100% 29%  59% 15.6% 151",
  "800    #06753d  150 90% 24%   49% 12.5% 153",
  "900    #086839  151 86% 22%   46% 11.1% 154  Yes",
  "950    #00361d  152 100% 11%  29% 7.0% 157",
].join("\n");

function parseOklchCssValue(value: string): string {
  const match = /^oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)\)$/.exec(value.trim());
  assert.ok(match, `Expected valid oklch(...) token, got: ${value}`);
  return chroma.oklch(Number(match[1]), Number(match[2]), Number(match[3])).hex();
}

describe("parseHex", () => {
  it("normalizes 6-digit, 3-digit, uppercase, and hashless hex strings", () => {
    assert.equal(parseHex("086839"), "#086839");
    assert.equal(parseHex("#086839"), "#086839");
    assert.equal(parseHex("  #086839 "), "#086839");
    assert.equal(parseHex("#ABC"), "#aabbcc");
    assert.equal(parseHex("0f8"), "#00ff88");
  });

  it("rejects malformed hex strings", () => {
    assert.throws(() => parseHex(""), /Invalid hex color/);
    assert.throws(() => parseHex("zzzzzz"), /Invalid hex color/);
    assert.throws(() => parseHex("#12345"), /Invalid hex color/);
    assert.throws(() => parseHex("rgb(0,0,0)"), /Invalid hex color/);
  });
});

describe("generatePalette (uicolors mode)", () => {
  it("matches uicolors.app output for #086839 character-for-character", () => {
    const palette = generatePalette(parseHex("086839"), { algorithm: "uicolors" });
    assert.equal(palette.algorithm, "uicolors");
    assert.equal(palette.closestFamily, "Green");
    assert.equal(formatPaletteTable(palette), EXPECTED_086839_TABLE);
  });

  it("selects a non-Neutral gray family for low-saturation inputs", () => {
    const palette = generatePalette(parseHex("#6e7378"), { algorithm: "uicolors" });
    assert.ok(palette.closestFamily && ["Slate", "Gray", "Zinc", "Stone"].includes(palette.closestFamily));
    assert.notEqual(palette.closestFamily, "Neutral");
    const lockedShades = palette.shades.filter((shade) => shade.locked);
    assert.equal(lockedShades.length, 1);
    assert.equal(lockedShades[0]?.hex, "#6e7378");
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

describe("generatePalette (default oklch mode)", () => {
  it("produces strictly decreasing perceptual lightness and avoids neon chroma blowouts", () => {
    const palette = generatePalette(parseHex("086839"));
    assert.equal(palette.algorithm, "oklch");
    assert.equal(palette.closestFamily, undefined);
    assert.equal(palette.shades.length, 11);

    const lightnesses = palette.shades.map((shade) => chroma(shade.hex).get("oklch.l"));
    for (let i = 1; i < lightnesses.length; i++) {
      assert.ok(
        lightnesses[i - 1]! > lightnesses[i]!,
        `Expected shade ${palette.shades[i - 1]!.number} to be lighter than ${palette.shades[i]!.number}`,
      );
    }

    const locked = palette.shades.filter((shade) => shade.locked);
    assert.equal(locked.length, 1);
    assert.equal(locked[0]?.hex, "#086839");

    const shade500 = palette.shades.find((shade) => shade.number === 500)!;
    assert.ok(chroma(shade500.hex).get("oklch.c") < 0.16);
  });

  it("maintains monotonic lightness when --lock shifts the anchor shade", () => {
    const palette = generatePalette(parseHex("086839"), {
      algorithm: "oklch",
      lockShade: parseShadeNumber("500"),
    });
    const shade500 = palette.shades.find((shade) => shade.number === 500);
    assert.equal(shade500?.hex, "#086839");
    assert.equal(shade500?.locked, true);

    const lightnesses = palette.shades.map((shade) => chroma(shade.hex).get("oklch.l"));
    for (let i = 1; i < lightnesses.length; i++) {
      assert.ok(lightnesses[i - 1]! > lightnesses[i]!);
    }
  });
});

describe("formatPalette (--json and --shadcn)", () => {
  it("formats structured JSON with all 11 shades", () => {
    const palette = generatePalette(parseHex("086839"), { algorithm: "oklch" });
    const parsed = JSON.parse(formatPalette(palette, "json")) as Palette;
    assert.equal(parsed.input, "#086839");
    assert.equal(parsed.algorithm, "oklch");
    assert.equal(parsed.shades.length, 11);
  });

  it("formats shadcn :root and .dark CSS variables with >= 4.5:1 primary contrast", () => {
    const palette = generatePalette(parseHex("086839"), { algorithm: "oklch" });
    const css = formatPalette(palette, "shadcn");

    const rootMatch = /:root\s*\{([\s\S]*?)\}/.exec(css);
    const darkMatch = /\.dark\s*\{([\s\S]*?)\}/.exec(css);
    assert.ok(rootMatch, "Expected :root block");
    assert.ok(darkMatch, "Expected .dark block");

    for (const block of [rootMatch[1]!, darkMatch[1]!]) {
      const primary = /--primary:\s*([^;]+);/.exec(block)?.[1];
      const foreground = /--primary-foreground:\s*([^;]+);/.exec(block)?.[1];
      assert.ok(primary && foreground);
      const ratio = chroma.contrast(parseOklchCssValue(primary), parseOklchCssValue(foreground));
      assert.ok(ratio >= 4.5, `Expected primary/foreground contrast >= 4.5, got ${ratio.toFixed(2)}`);
    }
  });
});

describe("runCli", () => {
  it("uses oklch by default and supports --uicolors for exact uicolors.app parity", () => {
    let defaultOut = "";
    assert.equal(
      runCli(["086839", "--json"], {
        stdout: (text) => (defaultOut += text),
        stderr: () => {},
      }),
      0,
    );
    assert.equal((JSON.parse(defaultOut) as Palette).algorithm, "oklch");

    let uicolorsOut = "";
    let stderr = "";
    const code = runCli(["086839", "--uicolors"], {
      stdout: (text) => (uicolorsOut += text),
      stderr: (text) => (stderr += text),
    });
    assert.equal(code, 0);
    assert.equal(stderr, "");
    assert.equal(uicolorsOut, `${EXPECTED_086839_TABLE}\n`);
  });

  it("supports --lock, --json, and --shadcn", () => {
    let shadcnOut = "";
    assert.equal(
      runCli(["086839", "--shadcn"], {
        stdout: (text) => (shadcnOut += text),
        stderr: () => {},
      }),
      0,
    );
    assert.match(shadcnOut, /:root \{/);
    assert.match(shadcnOut, /\.dark \{/);

    let lockOut = "";
    assert.equal(
      runCli(["086839", "--lock=500"], {
        stdout: (text) => (lockOut += text),
        stderr: () => {},
      }),
      0,
    );
    assert.match(lockOut, /^500\s+#086839\s+.*\s+Yes$/m);
  });

  it("returns exit code 1 on invalid input or conflicting format flags", () => {
    let stderr = "";
    assert.equal(
      runCli(["not-a-hex"], {
        stdout: () => {},
        stderr: (text) => (stderr += text),
      }),
      1,
    );
    assert.match(stderr, /Invalid hex color/);

    let conflictErr = "";
    assert.equal(
      runCli(["086839", "--json", "--shadcn"], {
        stdout: () => {},
        stderr: (text) => (conflictErr += text),
      }),
      1,
    );
    assert.match(conflictErr, /Cannot combine --json and --shadcn/);
  });
});
