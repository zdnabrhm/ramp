#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { formatPaletteTable } from "./format.js";
import {
  generatePalette,
  parseHex,
  parseShadeNumber,
  type GenerateOptions,
  type HexColor,
} from "./palette.js";

export type CliIo = {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
};

type ParsedCommand =
  | { readonly kind: "help" }
  | { readonly kind: "generate"; readonly hex: HexColor; readonly options: GenerateOptions };

const USAGE = `Usage: ramp <hex> [--lock <shade>]

Examples:
  ramp 086839
  ramp '#086839' --lock 500

Options:
  --lock <shade>  Lock the input color to a specific shade (50..950)
  -h, --help      Show this help message`;

export function runCli(argv: readonly string[], io: CliIo): number {
  try {
    const command = parseArgs(argv);
    if (command.kind === "help") {
      io.stdout(`${USAGE}\n`);
      return 0;
    }

    const palette = generatePalette(command.hex, command.options);
    io.stdout(`${formatPaletteTable(palette)}\n`);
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
  let lockShade: GenerateOptions["lockShade"];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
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

  const hex = parseHex(rawHex);
  const options: GenerateOptions = lockShade !== undefined ? { lockShade } : {};
  return { kind: "generate", hex, options };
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
  });
  process.exitCode = exitCode;
}
