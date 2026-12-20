# ramp

`ramp` turns one hex color into a contrast-solved 11-shade OKLCH palette (50 to 950) or a complete cohesive theme. It preserves your exact color at the shade closest in contrast, shifts dark hues using Tailwind reference curves so yellows stay warm instead of muddy olive, and keeps light pastels vivid in mid-tones. It has zero runtime dependencies.

## Quick start

With Node.js and pnpm installed, build and run the CLI from source.

```sh
git clone https://github.com/zdnabrhm/ramp.git
cd ramp
pnpm install
pnpm build
./dist/cli.js 086839
```

Interactive terminals show truecolor swatches next to each shade. Piped output stays plain text:

```text
Shade  Hex      HSL          OKLCH          Contrast                Locked
-----  -------  -----------  -------------  ----------------------  ------
50     #e9fcef  139 76% 95%  97% 0.026 156  W  1.1      D 18.6 AAA
100    #c5f8d7  141 78% 87%  94% 0.069 156  W  1.2      D 16.9 AAA
200    #81efac  143 77% 72%  87% 0.139 155  W  1.4      D 14.1 AAA
300    #40d87f  145 66% 55%  78% 0.179 153  W  1.9      D 10.8 AAA
400    #19b860  147 76% 41%  69% 0.176 152  W  2.6      D  7.6 AAA
500    #129d51  147 79% 34%  61% 0.157 152  W  3.5 AA+  D  5.7 AA
600    #108245  148 78% 29%  53% 0.133 153  W  4.9 AA   D  4.1 AA+
700    #086839  151 86% 22%  46% 0.111 154  W  6.9 AA   D  2.9      Yes
800    #0d4b2c  150 70% 17%  37% 0.081 156  W 10.2 AAA  D  1.9
900    #05341e  152 82% 11%  29% 0.063 157  W 13.8 AAA  D  1.4
950    #021d0f  149 87% 6%   21% 0.044 158  W 17.7 AAA  D  1.1
```

## Usage

Run `./dist/cli.js <hex> [options]` or use `ramp` if it is on your PATH. Pass three or six hex digits. Quote values that start with `#` so your shell treats them as arguments.

- `--lock <shade>` keeps your input color at a specific shade (`50` to `950`).
- `--theme` includes brand-tinted neutrals and harmonized `destructive`, `warning`, `success`, and `info` ramps.
- `--p3` outputs Display P3 gamut OKLCH values while keeping sRGB hex fallbacks.
- `--no-color` disables ANSI truecolor swatches on TTY output.
- `--uicolors` uses the legacy [UI Colors](https://uicolors.app/) HSL reference-matching algorithm.

## Export

Choose one output format per command:

```sh
./dist/cli.js 086839 --json > palette.json
./dist/cli.js 086839 --theme --json > theme.json
./dist/cli.js 086839 --shadcn > theme.css
./dist/cli.js 086839 --tailwind > tailwind-theme.css
./dist/cli.js 086839 --css > relative.css
```

- `--shadcn` emits 24 `:root` and `.dark` CSS variables with contrast-verified foreground pairs and stepped dark surfaces.
- `--tailwind` emits a Tailwind v4 `@theme` block for `brand`, `neutral`, `destructive`, `warning`, `success`, and `info`.
- `--css` emits live CSS relative color variables (`oklch(from var(--brand) ...)`) so changing `--brand` updates the palette at runtime.

## Library usage

```ts
import { generatePalette, generateTheme, formatTheme, parseHex } from "ramp";

const hex = parseHex("#086839");
const palette = generatePalette(hex, { gamut: "p3" });
const theme = generateTheme(hex);
const css = formatTheme(theme, "tailwind");
```

## Development

Tests import TypeScript source directly on Node.

```sh
pnpm typecheck
pnpm test
pnpm build
```
