# `playtest/` Policy & Documentation Directory

This directory documents **plan storage vs. private runtime storage**, slot isolation rules, and the PT observation-to-proof matrix for future attached `turtle-agent` testing.

**No settings files, executables, bearer tokens, credentials, real dungeon plans, or live traces belong in this directory.**

| File | Purpose |
|---|---|
| [`slot-policy.md`](slot-policy.md) | Separation of immutable bundle plan files from operator-managed private runtime/slot storage, lease isolation, and credential handling. |
| [`observation-matrix.md`](observation-matrix.md) | Mapping of `PT-01`–`PT-07` and `PT-REC-01`–`PT-REC-06` to required observations, stop boundaries, recovery actions, and gate status. |

Related contracts and runbooks:
- [`docs/playtest/overview.md`](../docs/playtest/overview.md)
- [`docs/playtest/rpc-lifecycle.md`](../docs/playtest/rpc-lifecycle.md)
- [`docs/runbooks/future-attached-playtest.md`](../docs/runbooks/future-attached-playtest.md)
