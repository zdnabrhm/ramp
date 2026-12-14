# ramp

`ramp` turns one hex color into 11 shades from 50 (lightest) to 950 (darkest). It builds the palette in OKLCH and keeps your exact color at the shade closest in lightness.

## Quick start

With Node.js and pnpm installed, build and run the CLI from source.

```sh
git clone https://github.com/zdnabrhm/ramp.git
cd ramp
pnpm install
pnpm build
./dist/cli.js 086839
```

The table shows each shade in hex, HSL, and OKLCH. The `Locked` column marks your input color. For `086839`, that’s shade 700.

```text
Shade  Hex      HSL           OKLCH          Locked
-----  -------  ------------  -------------  ------
50     #f4f8f5  135 22% 96%   98% 0.6% 153
100    #e6f0e9  138 25% 92%   95% 1.4% 155
200    #cde2d3  137 27% 85%   89% 3.0% 155
300    #a4ccb0  138 28% 72%   81% 5.8% 154
400    #77b28a  139 28% 58%   71% 8.5% 154
500    #4d9869  142 33% 45%   62% 10.4% 154
600    #2a7f4e  145 50% 33%   53% 11.2% 154
700    #086839  151 86% 22%   46% 11.1% 154  Yes
800    #005029  151 100% 16%  38% 9.6% 154
900    #00381b  149 100% 11%  30% 7.5% 154
950    #001f0d  145 100% 6%   21% 5.2% 155
```

## Usage

Run `./dist/cli.js <hex> [options]` or use `ramp` if it’s on your PATH. Pass three or six hex digits. If you include the leading `#`, quote the color so your shell treats it as an argument.

Use `--lock` with any shade number in the table. This keeps `#086839` at shade 500.

```sh
./dist/cli.js '#086839' --lock 500
```

To generate shades with the [UI Colors](https://uicolors.app/) HSL matching algorithm, use `--uicolors`.

```sh
./dist/cli.js 086839 --uicolors
```

## Export

Use `--json` to save the full palette or `--shadcn` to generate CSS variables for `:root` and `.dark`. Choose one format per command.

```sh
./dist/cli.js 086839 --json > palette.json
./dist/cli.js 086839 --shadcn > theme.css
```

The CSS includes primary, accent, their foreground colors, and the focus ring.

## Development

The tests import the compiled CLI, so rebuild after changing the source.

```sh
pnpm typecheck
pnpm build
pnpm test
```
