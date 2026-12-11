import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runCli } from "../dist/cli.js";
import { formatPaletteTable } from "../dist/format.js";
import { generatePalette, parseHex, parseShadeNumber } from "../dist/palette.js";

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

describe("generatePalette and formatPaletteTable", () => {
  it("matches uicolors.app output for #086839 character-for-character", () => {
    const palette = generatePalette(parseHex("086839"));
    assert.equal(palette.closestFamily, "Green");
    assert.equal(formatPaletteTable(palette), EXPECTED_086839_TABLE);
  });

  it("selects a non-Neutral gray family for low-saturation inputs", () => {
    const palette = generatePalette(parseHex("#6e7378"));
    assert.ok(["Slate", "Gray", "Zinc", "Stone"].includes(palette.closestFamily));
    assert.notEqual(palette.closestFamily, "Neutral");
    const lockedShades = palette.shades.filter((shade) => shade.locked);
    assert.equal(lockedShades.length, 1);
    assert.equal(lockedShades[0]?.hex, "#6e7378");
  });

  it("locks the exact input color to the requested shade when lockShade is set", () => {
    const palette = generatePalette(parseHex("086839"), {
      lockShade: parseShadeNumber("500"),
    });
    const shade500 = palette.shades.find((shade) => shade.number === 500);
    assert.equal(shade500?.hex, "#086839");
    assert.equal(shade500?.locked, true);
    assert.equal(palette.shades.filter((shade) => shade.locked).length, 1);
  });
});

describe("runCli", () => {
  it("prints the exact copy-paste table on valid input", () => {
    let stdout = "";
    let stderr = "";
    const code = runCli(["086839"], {
      stdout: (text) => (stdout += text),
      stderr: (text) => (stderr += text),
    });
    assert.equal(code, 0);
    assert.equal(stderr, "");
    assert.equal(stdout, `${EXPECTED_086839_TABLE}\n`);
  });

  it("supports --lock <shade> and --lock=<shade>", () => {
    for (const argv of [
      ["086839", "--lock", "500"],
      ["086839", "--lock=500"],
    ]) {
      let stdout = "";
      const code = runCli(argv, {
        stdout: (text) => (stdout += text),
        stderr: () => {},
      });
      assert.equal(code, 0);
      assert.match(stdout, /^500\s+#086839\s+.*\s+Yes$/m);
    }
  });

  it("returns exit code 1 and prints an error on invalid input", () => {
    let stdout = "";
    let stderr = "";
    const code = runCli(["not-a-hex"], {
      stdout: (text) => (stdout += text),
      stderr: (text) => (stderr += text),
    });
    assert.equal(code, 1);
    assert.equal(stdout, "");
    assert.match(stderr, /Invalid hex color/);
  });
});
