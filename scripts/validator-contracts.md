# Validator Contracts (`scripts/validator-contracts.md`)

Defines the input/output contract, exit semantics, failure classification, and manual fallback for each stock validation tool used in Phase 1 (`G0`–`G2`). No custom scripts are implemented in this phase.

## 1. JSON Parse Validator (`jq`)

- **Proposed version:** `jq 1.7.1`
- **Invocation:** `jq -e -s 'length == 1 and (.[0] | type == "object")' <FILE.json>`
- **Inputs:** Single owned UTF-8 JSON file outside `references/`, `local-data/`, and `artifacts/`.
- **Streams:** `stdout` emits `true` on pass (discarded with `>/dev/null` in CI); `stderr` emits parse error location on failure.
- **Exit codes:**
  - `0` — Single valid JSON document with object root.
  - Nonzero (`1`, `4`, `5`) — Syntax error, empty/multi-document stream, or non-object root.
- **Failure classification:** Syntax failure (`SC-01`), not a schema-negative pass.
- **Tool absence / manual fallback:** Mark `jq` check `blocked`. Temporary read-only fallback: `python -c "import json,sys; d=json.load(open(sys.argv[1],encoding='utf-8')); assert isinstance(d,dict)" <FILE.json>` or Node `JSON.parse`, noting clearly that it substitutes for `jq` and does not satisfy `jq`-specific version pin evidence at `G2`.

## 2. YAML Parse & Conversion Validator (`yq`)

- **Proposed version:** Mike Farah `yq v4.45.4`
- **Invocation:** `yq eval -o=json '.' <FILE.yml|FILE.yaml>`
- **Inputs:** Single owned UTF-8 YAML file within the restricted subset (no custom tags, anchors/aliases, or merge keys).
- **Streams:** `stdout` emits equivalent JSON; `stderr` emits YAML parse errors.
- **Exit codes:**
  - `0` — Parsed successfully to JSON.
  - Nonzero — YAML syntax or evaluation error.
- **Failure classification:** Parse failure (`SC-01`) or parity pipeline failure (`SC-02`). Note: duplicate-key and merge-key rejection may require future strict parser enforcement (`INPUT_DUPLICATE_KEY`, `INPUT_YAML_FEATURE_UNSUPPORTED`).
- **Tool absence / manual fallback:** Mark `yq` check `blocked`. If unavailable locally, record manual YAML inspection or substitute parser (e.g. Python `yaml.safe_load` if installed) while flagging the `yq` pin as unverified.

## 3. JSON Schema Draft 2020-12 Validator (`ajv-cli`)

- **Proposed versions:** `ajv-cli@5.0.0` with `ajv@8.17.1` on Node `22.16.0`
- **Compile invocation (`SC-01`):**
  `ajv compile --spec=draft2020 --strict=true -s <SUBJECT_SCHEMA> [-r <REF_SCHEMA> ...]`
- **Validate invocation (`SC-02`/`SC-03`/`SC-04`):**
  `ajv validate --spec=draft2020 --strict=true --all-errors --errors=json -s <SUBJECT_SCHEMA> [-r <REF_SCHEMA> ...] -d <INSTANCE_JSON>`
- **Inputs:** Local schema files under `schemas/v1/` (never network-fetched) and one target JSON instance.
- **Streams:**
  - `stdout` — Valid message on pass.
  - `stderr` — JSON array of validation errors (`keyword`, `instancePath`, `params`) when `--errors=json` is used on invalid data, or CLI/schema error text on startup failure.
- **Exit codes:**
  - `0` — Schema compiled cleanly (`compile`), or instance passed validation (`validate`).
  - Nonzero — Invalid instance (`validate`) **or** validator startup/schema error.
- **Failure classification:**
  - For **structural negatives (`SC-03`)**, nonzero exit counts as **PASS** only when `stderr` parses as structured validation errors containing the exact expected `keyword`, `instancePath`, and `missingProperty`/`additionalProperty` (when applicable). A tooling crash or missing file is ALWAYS a **FAIL**.
  - For **semantic fixtures (`SC-04`)**, exit `0` is required structurally; semantic rejection is deferred.
- **Tool absence / manual fallback:** Mark `ajv` checks `blocked`. Record exact schema keywords and instance paths to verify once `ajv-cli` is available (e.g. in CI or an isolated temp prefix).

## 4. Reference Integrity Check (`git` + `Get-FileHash`)

- **Invocation:**
  - `git --no-optional-locks -C references/<REPO> rev-parse HEAD`
  - `git --no-optional-locks -C references/<REPO> remote get-url origin`
  - `git --no-optional-locks -C references/<REPO> status --porcelain=v1 --untracked-files=all`
  - `Get-FileHash -Algorithm SHA256 references/clone-manifest.json`
- **Inputs:** All 16 read-only reference checkouts and `references/clone-manifest.json`.
- **Exit codes:** `0` with clean status and matching HEAD/origin/hash.
- **Failure classification:** Any dirty status, mismatched HEAD, or modified manifest hash fails `SC-05` immediately.
