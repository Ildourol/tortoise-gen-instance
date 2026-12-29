# Runbook: Scaffold Validation (`G2`)

> **Phase status:** Runnable now at **G0–G2** using stock validation tools only.
> **Forbidden:** No application/compiler builds, no package installation inside this repository, no access to `C:\Users\Admin\AntigravityProfiles\Projects Twow`, no writes to `references/` or `docs/prompts/`, and no DB/server/game calls.

## Purpose

This runbook documents the exact preconditions, read-only validation commands (`V1`–`V7`), expected outcomes, and triage steps used to verify the scaffold against `SC-01`–`SC-05` in [validation-matrix.md](../qa/validation-matrix.md).

## Preconditions

1. Working directory is the guarded project root: `C:\Users\Admin\AntigravityProfiles\Project Headless Map Design`.
2. Confirm no symlink, junction, or redirection escapes the project root or points into `Projects Twow`.
3. Proposed CI/tool baseline:
   - `ubuntu-24.04` (CI runner)
   - Node `22.16.0`
   - `ajv-cli@5.0.0` with `ajv@8.17.1`
   - Mike Farah `yq v4.45.4`
   - `jq 1.7.1`
   - PowerShell `7.4.x` (local mirror if used; record exact shell version if running Windows PowerShell 5.1)
4. **Observed local host note (2026-12-29):** `node`, `npm`, `npx`, and `git` are installed; `ajv`, `jq`, `yq`, and `pwsh` are currently `MISSING` on `PATH`. The project root is **not** a Git repository (`Test-Path .git` is `False`). Missing tools must be recorded as `blocked` — never fabricate a pass or install dependencies into the project tree.

## Verification Commands (`V1` – `V7`)

Run from the project root. Substitute actual owned paths for uppercase operands.

### V1 · File presence, case, size, and local link audit

```powershell
Get-Item -LiteralPath 'OWNED_PATH' -ErrorAction Stop | Select-Object FullName,Length,Attributes
```

- **Expect:** Exact casing, regular nonempty file, approved parent chain, valid UTF-8 (no BOM), LF newlines with final newline.
- **Manual companion check:** Every relative Markdown link resolves to an existing path in the 213-path allowlist; every code fence is properly closed.

### V2 · Strict single-document JSON & YAML parse (`SC-01`)

```powershell
jq -e -s 'length == 1 and (.[0] | type == "object")' FILE.json
yq eval -o=json '.' FILE.yml
```

- **Expect:** Exit `0` for every owned `.json`, `.yaml`, `.yml`, and both inactive workflow templates under `eng/validation/`.
- **Note:** Parser-level rejection of duplicate keys, YAML aliases, merge keys, custom tags, or nonfinite numbers is deferred unless the selected stock tool explicitly proves it.

### V3 · Read-only reference integrity (`SC-05`)

```powershell
git --no-optional-locks -C references/REPO rev-parse HEAD
git --no-optional-locks -C references/REPO remote get-url origin
git --no-optional-locks -C references/REPO status --porcelain=v1 --untracked-files=all
Get-FileHash -Algorithm SHA256 references/clone-manifest.json
```

- **Expect:** Before/after HEADs, origins, and clean statuses match for all 16 reference repositories; `references/clone-manifest.json` SHA-256 is unchanged.
- **Observed baseline hash (2026-12-29):** `490C8D7D5F821F14F436F82F7C623551EC77C4EE731D8E6B2388CE34F602DC02`.

### V4 · Draft 2020-12 schema compilation & instance routing (`SC-01` – `SC-04`)

Compile each of the 15 schemas (10 in `WP4`, 5 in `WP8`) with repeated `-r` for all local dependency schemas (excluding the subject schema itself):

```powershell
ajv compile --spec=draft2020 --strict=true -s schemas/v1/blueprint.schema.json
ajv validate --spec=draft2020 --strict=true --all-errors --errors=json -s schemas/v1/blueprint.schema.json -d blueprints/area.example.json
ajv validate --spec=draft2020 --strict=true --all-errors --errors=json -s schemas/v1/blueprint.schema.json -d tests/fixtures/invalid/invalid-tile.json
```

- **Expect:**
  - `ajv compile`: exit `0` for all 15 schemas; zero network lookups, zero duplicate/unresolved `$id`.
  - Positive examples (`SC-02`) and all 5 semantic fixtures (`SC-04`): exit `0`.
  - All 8 structural negatives (`SC-03`): nonzero exit **for invalid data** with the exact expected `keyword`, `instancePath`, and `missingProperty` / `additionalProperty` where applicable (e.g., `invalid-tile.json` → `maximum` at `/tiles/0/tileX`).
  - A nonzero validator crash or missing `-r` ref is a **failed** check, never an expected negative pass.

### V5 · YAML/JSON blueprint parity (`SC-02`)

```powershell
yq eval -o=json '.' examples/blueprints/minimal-flat.yaml | jq -e -s 'length == 2 and .[0] == .[1]' examples/blueprints/minimal-flat.json -
jq -e -s 'length == 2 and .[0] == .[1]' examples/blueprints/minimal-flat.json blueprints/instance.example.json
```

- **Expect:** Both commands print `true` and exit `0`.

### V6 · Playtest plan byte digest (`PT-01` scaffold check)

```powershell
Get-FileHash -Algorithm SHA256 examples/playtest/minimal-flat.json
(Get-Item -LiteralPath examples/playtest/minimal-flat.json).Length
```

- **Expect:** SHA-256 and byte count match the `playtest/dungeons/minimal-flat.json` entry in `examples/contracts/bundle-manifest.example.json` (UTF-8, no BOM, LF including final newline).

### V7 · Whitespace / diff check (`SC-05`)

```powershell
git diff --check
```

- **Applicability:** Run only when the project root is itself a Git repository. Because the current root has no `.git`, do **not** initialize Git; supplement with explicit new-file allowlist, encoding, and trailing-whitespace inspection.

## Triage Guide

| Failure Symptom | Likely Cause | Action |
|---|---|---|
| `ajv`/`jq`/`yq`/`pwsh` missing locally | Tool absent on workstation `PATH` | Mark affected checks `blocked` with exact tool status per [evidence-format.md](../qa/evidence-format.md); run in pinned CI (`.github/workflows/scaffold-validation.yml`). |
| Unresolved `$ref` or network attempt in `ajv` | Missing `-r` local schema argument or wrong `$id` | Pass all dependent local schemas via `-r`; confirm non-network `$id` namespace with `WP4`/`WP8`. |
| Semantic fixture exits nonzero in `ajv` | Structural mutation crept into semantic fixture | Route back to `WP4` to keep semantic fixtures strictly schema-valid (`SC-04`). |
| Structural negative exits `0` | Schema constraint too loose or wrong `-s` schema routed | Route to `WP4`/`WP8`; check `tests/fixtures/cases.json` routing. |
| Broken relative link in Markdown | Renamed/uncreated sibling leaf or wrong depth | Check against the 213-path allowlist and coordinate with the leaf owner. |
| `references/` hash or status changed | Unauthorized edit inside read-only tree | Stop immediately, report the exact diff to Coordinator, do **not** run destructive reset without approval. |
| Forbidden extension or source file found | App/script/SQL/C++ file created in scaffold phase | Remove only if owned by your lease or escalate to Coordinator to preserve phase boundary. |

## Output & Handoff

Record every run (including blocked tools, exact versions, and exit codes) using [evidence-format.md](../qa/evidence-format.md) and `templates/review/validation-evidence.md`. Do not claim G2 complete until all sibling packages (`WP1`–`WP8`) are integrated and reconciled.
