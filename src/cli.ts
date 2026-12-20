#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { formatPalette, formatTheme, type OutputFormat } from "./format.ts";
import {
  generatePalette,
  parseHex,
  parseShadeNumber,
  type Gamut,
  type GenerateOptions,
  type HexColor,
  type PaletteAlgorithm,
} from "./palette.ts";
import { generateTheme } from "./theme.ts";

export type CliIo = {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
  readonly isColor?: boolean;
};

type ParsedCommand =
  | { readonly kind: "help" }
  | {
      readonly kind: "generate";
      readonly hex: HexColor;
      readonly options: GenerateOptions;
      readonly format: OutputFormat;
      readonly includeTheme: boolean;
      readonly noColor: boolean;
    };

const USAGE = `Usage: ramp <hex> [options]

Examples:
  ramp 086839
  ramp '#086839' --lock 500
  ramp 086839 --theme
  ramp 086839 --shadcn
  ramp 086839 --tailwind
  ramp 086839 --css
  ramp 086839 --json
  ramp 086839 --p3
  ramp 086839 --uicolors

Options:
  --uicolors      Use the uicolors.app HSL reference-matching algorithm
  --lock <shade>  Lock the input color to a specific shade (50..950)
  --p3            Emit Display P3 gamut OKLCH values with sRGB hex fallbacks
  --theme         Include tinted neutral and harmonized semantic ramps
  --json          Output structured JSON
  --shadcn        Output full shadcn/ui :root and .dark CSS variables
  --tailwind      Output Tailwind v4 @theme CSS variables
  --css           Output live CSS relative color variables
  --no-color      Disable ANSI truecolor swatches in table output
  -h, --help      Show this help message`;

export function runCli(argv: readonly string[], io: CliIo): number {
  try {
    const command = parseArgs(argv);
    if (command.kind === "help") {
      io.stdout(`${USAGE}\n`);
      return 0;
    }

    const tableOptions = { color: Boolean(io.isColor) && !command.noColor };
    const shouldBuildTheme =
      command.includeTheme ||
      command.format === "shadcn" ||
      command.format === "tailwind" ||
      command.format === "css";

    if (shouldBuildTheme) {
      const theme = generateTheme(command.hex, command.options);
      io.stdout(`${formatTheme(theme, command.format, tableOptions)}\n`);
      return 0;
    }

    const palette = generatePalette(command.hex, command.options);
    const paletteFormat = command.format === "json" ? "json" : "table";
    io.stdout(`${formatPalette(palette, paletteFormat, tableOptions)}\n`);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    io.stderr(`${message}\n`);
    return 1;
  }
}

function parseArgs(argv: readonly string[]): ParsedCommand {
  if (argv.length === 0 || argv.includes("-h") || argv.includes("--help")) {
    return { kind: "help" };
  }

  let rawHex: string | undefined;
  let algorithm: PaletteAlgorithm = "oklch";
  let gamut: Gamut = "srgb";
  let lockShade: GenerateOptions["lockShade"];
  let format: OutputFormat | undefined;
  let includeTheme = false;
  let noColor = false;

  const setFormat = (next: OutputFormat) => {
    if (format !== undefined && format !== next) {
      throw new Error(`Cannot combine --${format} and --${next}. Choose one output format.`);
    }
    format = next;
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--uicolors") {
      algorithm = "uicolors";
      continue;
    }

    if (arg === "--p3") {
      gamut = "p3";
      continue;
    }

    if (arg === "--theme") {
      includeTheme = true;
      continue;
    }

    if (arg === "--no-color") {
      noColor = true;
      continue;
    }

    if (arg === "--json") {
      setFormat("json");
      continue;
    }

    if (arg === "--shadcn") {
      setFormat("shadcn");
      continue;
    }

    if (arg === "--tailwind") {
      setFormat("tailwind");
      continue;
    }

    if (arg === "--css") {
      setFormat("css");
      continue;
    }

    if (arg === "--lock") {
      const value = argv[++i];
      if (!value) {
        throw new Error("Missing value for --lock. Example: --lock 500");
      }
      lockShade = parseShadeNumber(value);
      continue;
    }

    if (arg.startsWith("--lock=")) {
      lockShade = parseShadeNumber(arg.slice("--lock=".length));
      continue;
    }

    if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    }

    if (rawHex !== undefined) {
      throw new Error(`Unexpected extra argument: ${arg}`);
    }

    rawHex = arg;
  }

  if (rawHex === undefined) {
    throw new Error("Missing hex color.\n\n" + USAGE);
  }

  if (format === "css" && algorithm === "uicolors") {
    throw new Error(
      "Cannot combine --css and --uicolors. Live CSS relative colors require OKLCH mode.",
    );
  }

  if (gamut === "p3" && algorithm === "uicolors") {
    throw new Error("Cannot combine --p3 and --uicolors. Display P3 gamut requires OKLCH mode.");
  }

  const hex = parseHex(rawHex);
  const options: GenerateOptions =
    lockShade !== undefined ? { algorithm, gamut, lockShade } : { algorithm, gamut };

  return {
    kind: "generate",
    hex,
    options,
    format: format ?? "table",
    includeTheme,
    noColor,
  };
}

function isMainModule(): boolean {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  const exitCode = runCli(process.argv.slice(2), {
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
    isColor: Boolean(process.stdout.isTTY) && !process.env.NO_COLOR,
  });
  process.exitCode = exitCode;
}
