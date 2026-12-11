# ramp

CLI color ramp generator producing Tailwind-style `50..950` shade scales in a copy-pasteable plain-text table.

## Usage

```bash
ramp 086839
ramp 086839 | pbcopy
ramp '#086839' --lock 500
```

## Development

```bash
pnpm install
pnpm typecheck
pnpm build
pnpm test
```
