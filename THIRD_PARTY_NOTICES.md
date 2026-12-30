# Third-Party Notices (Provenance & Runtime Dependencies)

> **Important:** This file indexes (1) the **16 inspection-only read-only reference repositories** held under `references/`, (2) the **project-local external working clone** under `tools/external/turtle-agent`, and (3) the **workspace runtime/toolchain packages** used by `hmd` v0.1.0. **No copyleft upstream code, game definitions, binaries, artwork, or game data are vendored, linked, copied, or redistributed into `hmd` core.**
>
> **No project license is assigned yet (`AUTH-07`, `PENDING`).** Any future license text, attribution bundle, or component adoption requires an explicit decision and review per [docs/references/licensing-and-reuse.md](docs/references/licensing-and-reuse.md).

## Workspace Toolchain & Runtime Dependencies (`hmd` v0.1.0)

| Package / Runtime | Version | Role | License | Notes |
|---|---|---|---|---|
| Node.js | `26.14.0` | Runtime | `MIT` (Node.js license terms) | Installed on host; executes `hmd` and verification suite |
| npm | `11.21.3` | Package manager | `Artistic-2.0` | Installed on host |
| TypeScript | `5.9.3` | Compiler / dev toolchain | `Apache-2.0` | Compiles `hmd` under `src/` |
| `ajv` | `8.17.1` | Runtime JSON Schema validator | `MIT` | Validates Draft 2020-12 schemas and contracts |

## Manifest Baseline (`references/`)

- **Manifest:** `references/clone-manifest.json` (read-only)
- **Verified SHA-256:** `490c8d7d5f821f14f436f82f7c623551ec77c4ee731d8e6b2388ce34f602dc02`
- **Pinned repositories:** 16 (all verified clean with matching origins and full commit HEADs)

## Pinned Inspection-Only References (16)

| Repo key | Category | Origin URL | Pinned HEAD (full) | License evidence (bounded) | Later disposition | Audit |
|---|---|---|---|---|---|---|
| `salmiak` | `user-shared` | `https://github.com/ViggoL/salmiak.git` | `b5f61b02e9a9afe0c50fe8ad23edda27d8df27d0` | No tracked `LICENSE`/`LICENCE`/`COPYING` found (`missing`, SPDX `NOASSERTION`). | `reference-only` / `permission-required` (clean-room only without written permission) | [salmiak.md](docs/references/audits/salmiak.md) |
| `salmiak-celguar` | `user-shared` | `https://github.com/celguar/salmiak.git` | `92e42a168eb763e614c67a4222a38c2da25a71c7` | No tracked `LICENSE`/`LICENCE`/`COPYING` found (`missing`, SPDX `NOASSERTION`). Fork provenance distinct from upstream. | `reference-only` / `permission-required` (permission must cover upstream and fork contributions) | [salmiak-celguar.md](docs/references/audits/salmiak-celguar.md) |
| `noggit-cinder` | `user-shared` | `https://github.com/pkuzic/noggit-cinder.git` | `f0cbf2764773a9458e8fe44b94b93fb4adbfd83b` | `COPYING` and README identify GPL v3 family (`NOASSERTION` for unverified only/or-later scope). Trace Noggit Red/Azure, `src/external/`, and submodules separately. | `reference-only` / `copyleft-review` | [noggit-cinder.md](docs/references/audits/noggit-cinder.md) |
| `MangosSuperUI` | `user-shared` | `https://github.com/Yafrovon/MangosSuperUI.git` | `c04f490d39ef1a87951fdae138570e3ecb1964bb` | `LICENSE` and README identify GPL v2 family (`NOASSERTION` where exact scope is unclear). Scope bundled web libs, SuperUI-Core, and MSUIClient separately. | `reference-only` / `copyleft-review` | [MangosSuperUI.md](docs/references/audits/MangosSuperUI.md) |
| `vale` | `user-shared` | `https://github.com/adonikaner/vale.git` | `38550d5e539f997be37a4ac122db4c0211d98ea8` | `LICENSE`, README, and workspace `Cargo.toml` declare `GPL-3.0-or-later`. Separately vendored `wgpu-hal` has `LICENSE.APACHE`, `LICENSE.MIT`, and its own manifest. | `reference-only` / `copyleft-review` | [vale.md](docs/references/audits/vale.md) |
| `stonegiant` | `user-shared` | `https://gitlab.com/stonegiant/stonegiant.git` | `2675c526955b30f8f3024bfb4cdbe74340a95c5d` | `COPYING`, README, and `THIRD-PARTY-NOTICES.md` identify GPL v3 family (`NOASSERTION` where exact scope is unclear). Review inherited archives, format libs, and fonts separately. | `reference-only` / `copyleft-review` | [stonegiant.md](docs/references/audits/stonegiant.md) |
| `warcraft-rs` | `discovered` | `https://github.com/wowemulation-dev/warcraft-rs.git` | `476dd2786cb414e1e4e603ec5ca291d7917ad44c` | `LICENSE-MIT`, `LICENSE-APACHE`, and workspace `Cargo.toml` declare `MIT OR Apache-2.0`. | `candidate-review` (component-level after crate, feature, transitive, fixture, and notice review) | [warcraft-rs.md](docs/references/audits/warcraft-rs.md) |
| `Warcraft.NET` | `discovered` | `https://github.com/ModernWoWTools/Warcraft.NET.git` | `7789b2e4817af9789111333c59df89d8c0fd6595` | `LICENSE` and README identify GPL v3; `IBinarySerializable.cs` and adjacent interface headers declare `GPL-3.0-or-later` (`NOASSERTION` elsewhere). Review ImageSharp separately. | `reference-only` / `copyleft-review` | [Warcraft.NET.md](docs/references/audits/Warcraft.NET.md) |
| `DBCD` | `discovered` | `https://github.com/wowdev/DBCD.git` | `7230c497c697f2e27832613e266a4bb2d6797941` | `LICENSE` is `MIT`. Review `DBDefsLib`, loaded definitions, table bytes, and provider behavior separately. | `candidate-review` (code candidate after dependency/data review) | [DBCD.md](docs/references/audits/DBCD.md) |
| `WoWDBDefs` | `discovered` | `https://github.com/wowdev/WoWDBDefs.git` | `f7071517cd5f0d04e0abe90cdd377ad08e9cf2e3` | `LICENSE.md` splits **code** (`BSD-3-Clause`) and **data** (`CC-BY-SA-4.0`). Definitions and derived datasets require separate provenance review. | `candidate-review` (code) / `data-provenance-review` (definitions & data) | [WoWDBDefs.md](docs/references/audits/WoWDBDefs.md) |
| `wow_dbc` | `discovered` | `https://github.com/gtker/wow_dbc.git` | `cb5279bb6277d892dd64d66bdb81304a9f6abbb1` | Root and crate `LICENSE-MIT`, `LICENSE-APACHE`, README, and `Cargo.toml` identify `MIT OR Apache-2.0`. Separate handwritten code from generated rows and `rxml/xml/` (Ember permission + WoWDBDefs derivation noted). | `candidate-review` (code) / `data-provenance-review` (generated rows & XML) | [wow_dbc.md](docs/references/audits/wow_dbc.md) |
| `turtle-agent` | `user-shared` | `https://gitlab.com/tortoisebots/turtle-agent.git` | `b52ca58c297e00ecfc3ca741b9412360f5195e7d` | `README.md`, `LICENSE`, and `NOTICE` identify **`AGPL-3.0-or-later`** for this revision. Review `agent-wow` (MIT portions), Detour (zlib portions), addon-related material, and data sources separately. | **`reference-only` in `references/`** / separate external clone at `tools/external/turtle-agent` — **external subprocess only** (plan file + authenticated `127.0.0.1` JSON-RPC; no linking, import, copied code, copied plans, or binary redistribution) | [turtle-agent.md](docs/references/audits/turtle-agent.md) |
| `OathForge` | `user-shared` | `https://github.com/ImJustABoredDad/OathForge.git` | `435dd8942ed856c0bbea674b44bf5d78f81db719` | Root `LICENSE` is **`MIT`** (copyright 2026 Oath Forge). Eligible for later copying/adaptation of covered material with copyright and permission notice retained. Private npm metadata is a separate fact. | `candidate-review` (per-file lineage, `package-lock`, third-party data, assets, and notices reviewed before any adoption) | [OathForge.md](docs/references/audits/OathForge.md) |
| `warcraft_cli` | `discovered` | `https://github.com/aurokin/warcraft_cli.git` | `376f5aec0aad29b4cf4e290b2879ec3e91870fde` | No tracked license/copying file or grant found in reviewed README and TOML metadata (`NOASSERTION`). | `reference-only` / `permission-required` (independently describe interface behavior only) | [warcraft_cli.md](docs/references/audits/warcraft_cli.md) |
| `wow-alchemy` | `discovered` | `https://github.com/davidrios/wow-alchemy.git` | `cb470e9dcbefc9184ffcd70be7fd69e40140b1ee` | `Apache-2.0` in `LICENSE` and workspace `Cargo.toml`; README links a differently named file and contains ambiguous dual-license contribution wording. Inherited `warcraft-rs` files require component audit. | `candidate-review` (audit inherited files, notices, and contributions before adoption) | [wow-alchemy.md](docs/references/audits/wow-alchemy.md) |
| `WoW-Map-Asset-Parser` | `discovered` | `https://github.com/stoneharry/WoW-Map-Asset-Parser.git` | `f3b1736525e8030f7c0653d51094b672251a4e1d` | No tracked license file or README grant found (`NOASSERTION`). | `reference-only` / `permission-required` (inspect dependency traversal only) | [WoW-Map-Asset-Parser.md](docs/references/audits/WoW-Map-Asset-Parser.md) |

## Special Isolation Notes

### `turtle-agent` (`AGPL-3.0-or-later`) External Subprocess Boundary
- `references/turtle-agent` remains strictly read-only and untouched at `b52ca58c297e00ecfc3ca741b9412360f5195e7d`.
- A separate **project-local external working clone** exists at `tools/external/turtle-agent` (detached HEAD `b52ca58c297e00ecfc3ca741b9412360f5195e7d`, origin `https://gitlab.com/tortoisebots/turtle-agent.git`) for future authorized build/isolation evaluation only.
- Any integration with `hmd` is **exclusively as an external subprocess** communicating via a versioned JSON dungeon plan (`turtle-agent-plan`, `version: 1`) and authenticated literal loopback (`127.0.0.1`) JSON-RPC invoked through the upstream slot CLI.
- No linking, library import, package adoption, copied source code, copied plans, or binary redistribution into `hmd` core is authorized.
- A process boundary is an engineering separation; it does not by itself settle licensing, reuse, or distribution obligations. Formal review lives in [docs/references/licensing-and-reuse.md](docs/references/licensing-and-reuse.md), ADR 0008, and ADR 0010.

### `OathForge` (`MIT`) Candidate Review Boundary
- Root `LICENSE` grants MIT terms (copyright 2026 Oath Forge).
- Per-file transfer dispositions (`D`, `P`, `X`) live under [ports/oathforge-1.12/README.md](ports/oathforge-1.12/README.md) and [ports/oathforge-1.12/module-matrix.md](ports/oathforge-1.12/module-matrix.md).
- Any copy or adaptation of covered MIT material must retain the original copyright and permission notice and verify third-party dependencies, assets, and data lineage separately.

## Related Documentation

- Full component reuse register: [docs/references/licensing-and-reuse.md](docs/references/licensing-and-reuse.md)
- Reference index and capability synthesis: [docs/references/README.md](docs/references/README.md), [docs/references/capability-matrix.md](docs/references/capability-matrix.md), [docs/references/headless-writers.md](docs/references/headless-writers.md)
- Asset provenance & patch policy ADR: [docs/adr/0005-asset-provenance-and-patch-policy.md](docs/adr/0005-asset-provenance-and-patch-policy.md)
- External playtest ADR: [docs/adr/0008-external-turtle-agent-playtest.md](docs/adr/0008-external-turtle-agent-playtest.md)
- V4.2 multimodal & managed backends ADR: [docs/adr/0010-v42-multimodal-and-managed-backends.md](docs/adr/0010-v42-multimodal-and-managed-backends.md)

## Game Data Notice

World of Warcraft and Turtle WoW game files (`ADT`, `WDT`, `WDL`, `DBC`, `MPQ`, `WMO`, `M2`, `BLP`, artwork, audio, and server data) are **not** included in this repository and must never be committed here. Users supply authorized local copies only in later gated phases (`G3`–`G5`).
