# ramp

CLI color ramp generator producing Tailwind-style `50..950` shade scales in a copy-pasteable plain-text table, JSON, or shadcn/ui CSS variables.

## Usage

```bash
ramp 086839
ramp 086839 | pbcopy
ramp 086839 --oklch
ramp '#086839' --lock 500
ramp 086839 --oklch --shadcn
ramp 086839 --json
```

## Development

```bash
pnpm install
pnpm typecheck
pnpm build
pnpm test
```
