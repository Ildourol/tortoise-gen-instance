# Local Scaffold Validation (`eng/validation/`)

This directory mirrors the static checks executed by [.github/workflows/scaffold-validation.yml](../../.github/workflows/scaffold-validation.yml) using two inactive workflow templates:

- [lint.workflow.template.yml](./lint.workflow.template.yml) — Syntax, YAML/JSON parse, and path-scope lint (`SC-01`, `SC-05`)
- [contracts.workflow.template.yml](./contracts.workflow.template.yml) — Draft 2020-12 schema compilation and fixture routing (`SC-01`–`SC-04`)

## Local Read-Only Verification Commands (`V1`–`V7`)

Run from the workspace root (`C:\Users\Admin\AntigravityProfiles\Project Headless Map Design`). Record exact command, tool version, and exit code. Distinguish missing tools as `blocked` rather than silently skipping.

```powershell
# V1: Verify exact case, regular nonempty file, and attributes
Get-Item -LiteralPath 'OWNED_PATH' -ErrorAction Stop | Select-Object FullName,Length,Attributes

# V2: Parse JSON (single document, object root) and YAML
jq -e -s 'length == 1 and (.[0] | type == "object")' FILE.json
yq eval -o=json '.' FILE.yml

# V3: Verify read-only reference checkouts and clone manifest hash
git --no-optional-locks -C references/REPO rev-parse HEAD
git --no-optional-locks -C references/REPO remote get-url origin
git --no-optional-locks -C references/REPO status --porcelain=v1 --untracked-files=all
Get-FileHash -Algorithm SHA256 references/clone-manifest.json

# V4: Compile Draft 2020-12 schemas and validate positive/negative instances
ajv compile --spec=draft2020 --strict=true -s schemas/v1/blueprint.schema.json
ajv validate --spec=draft2020 --strict=true --all-errors --errors=json -s schemas/v1/blueprint.schema.json -d blueprints/area.example.json
ajv validate --spec=draft2020 --strict=true --all-errors --errors=json -s schemas/v1/blueprint.schema.json -d tests/fixtures/invalid/invalid-tile.json

# V5: Verify YAML/JSON blueprint parity and instance example equality
yq eval -o=json '.' examples/blueprints/minimal-flat.yaml | jq -e -s 'length == 2 and .[0] == .[1]' examples/blueprints/minimal-flat.json -
jq -e -s 'length == 2 and .[0] == .[1]' examples/blueprints/minimal-flat.json blueprints/instance.example.json

# V6: Verify canonical playtest plan digest and byte count
Get-FileHash -Algorithm SHA256 examples/playtest/minimal-flat.json
(Get-Item -LiteralPath examples/playtest/minimal-flat.json).Length

# V7: Whitespace/diff check (only if root is a Git repository)
git diff --check
```

## Expected Exit Semantics

| Check | Input Class | Expected Exit | Acceptance Requirement |
|---|---|---|---|
| `SC-01` | Owned JSON/YAML & Draft 2020-12 schemas | `0` | Valid syntax, single document, strict compile passes with local `-r` refs only |
| `SC-02` | Positive examples & YAML/JSON pair | `0` | Instance validates cleanly; parsed YAML equals parsed JSON |
| `SC-03` | Structural negative fixtures | **nonzero** | Reports exact expected `keyword` and `instancePath` (never accept tooling startup crash as pass) |
| `SC-04` | Semantic negative fixtures | `0` (structural) | Passes structural schema; deferred semantic rule recorded in `tests/fixtures/cases.json` |
| `SC-05` | Path allowlist & `references/` | `0` | No non-README files in `src/`, no secrets or real `settings.json`, unchanged reference HEADs |
