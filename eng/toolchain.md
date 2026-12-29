# Scaffold Validation Toolchain (`eng/toolchain.md`)

Only **scaffold validation tools** are specified for Phase 1 (`G0`–`G2`). No runtime compiler toolchain, package manager lockfile, or application SDK is selected or installed in this workspace.

## Proposed Scaffold Baseline (`G0`–`G2`)

| Tool | Proposed Version | Purpose | Platform / Resolution Assumptions |
|---|---|---|---|
| GitHub Actions Runner | `ubuntu-24.04` | Executes static scaffold CI checks | Read-only checkout (`contents: read`), no secrets, no external services |
| Node.js | `22.16.0` | Runtime host for `ajv-cli` | Installed outside workspace tree during CI |
| `ajv-cli` / `ajv` | `5.0.0` / `8.17.1` | JSON Schema Draft 2020-12 strict compile and validate (`SC-01`–`SC-04`) | Local schema resolution only via `-s` and repeated `-r`; no network `$ref` fetching |
| `yq` (Mike Farah) | `v4.45.4` | YAML parsing and YAML-to-JSON conversion (`SC-01`, `SC-02`) | Installed in temp directory outside workspace tree |
| `jq` | `1.7.1` | Strict single-document JSON parsing and structural equality checks (`SC-01`, `SC-02`) | Stock runner package or verified local binary |
| PowerShell | `7.4.x` (local mirror, optional) | Windows local check commands (`V1`–`V7`) | Record exact local patch version in handoff; note when absent |

### Pinning and Offline Assumptions

- At `G2`, replace action tags (`actions/checkout@v4`, `actions/setup-node@v4`) in `.github/workflows/scaffold-validation.yml` with verified full commit SHAs and record release digests.
- Schema `$id` values use a stable non-network-dependent URI namespace; validators register all local files under `schemas/v1/` explicitly with `-r`.
- Keep all tool installation caches and temporary directories outside the project root.

## Deferred Runtime Toolchain Candidates (`ADR 0002`, Proposed)

Runtime build/compiler toolchain selection is **explicitly deferred** to a reviewed decision under [ADR 0002](../docs/adr/0002-toolchain-and-adapters.md) after `G1`/`G2`:

- **C# / .NET** (e.g., evaluating Salmiak/DBCD patterns)
- **Rust** (e.g., evaluating warcraft-rs/wow_dbc patterns)
- **Mixed adapter architecture** (independent CLI orchestration around verified format adapters)

No runtime SDK, compiler manifest, lockfile, or third-party library is adopted in Phase 1.
