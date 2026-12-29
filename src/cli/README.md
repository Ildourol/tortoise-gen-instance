# Component: `src/cli`

**Status:** Implemented (`hmd` v0.1.0 offline CLI).

## Responsibility
Implements the `hmd [global flags] <command> [command flags]` CLI surface returning deterministic JSON envelopes (`--dialect agent|scaffold`, `--pretty`/`--compact`, `--fields`, `--fields-strict`, `--dry-run`, `--help`/`-h`, `--version`/`-v`/`-V`). Supports per-command help, pack state loading, schema-validated inputs, and honest offline exit codes (`0`–`6`). No stdin prompts, streaming, implicit network, direct install, or database apply commands.

## Modules
- `main.ts` — entry point, `run()`, dialect-preserving `fallbackRequest()`, and error-to-envelope conversion.
- `argv.ts` — strict flag and multi-word verb parser (including per-command `--help`, `--version`, and resolved boolean conflict checks for `--pretty`/`--compact`).
- `commands/index.ts` — handlers for `help`, `version`, `doctor`, `schema`, `init`, `new`, `plan`, `validate`, `compile`, `preview`, `pack-mpq`, `inspect`, `optimize`, `export`, `rollback check`, and `playtest plan|validate|dry-run|attach|analyze`.
- `context.ts` — default synthetic pack/profile/server/ledger builders (aligned physical grant domains matching `src/server-export/id-allocator.ts`), safe schema validation wrapper (`safeValidate`), pack state discovery, and blueprint/receipt loaders.
- `envelope.ts` — `agent` and `scaffold` wire serializers.
- `projection.ts` — `--fields` dot-path projection and `--fields-strict` enforcement.
- `registry.ts` — command names, global flags, exit codes, and response descriptors.

## Permitted Dependencies
- Depends on: `src/core`, `src/assets`, `src/compiler`, `src/formats`, `src/optimizer`, `src/packaging`, `src/playtest`, `src/server-export`.
- Must NOT depend on: GUI/GL frameworks, live DB clients, or `turtle-agent` internals.

## Governance
- **ADRs:** [ADR 0002](../../docs/adr/0002-toolchain-and-adapters.md), [ADR 0001](../../docs/adr/0001-scaffold-boundary.md)
- **Schemas:** `schemas/v1/cli-envelope.schema.json`
- **Boundary:** Live `playtest attach` remains gated behind future `G5` isolated-server approval (`exit 3` without `--approval`, `exit 6` offline).
