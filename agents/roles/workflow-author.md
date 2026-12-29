# Role: Workflow Author

- **Alias:** G (WP7)
- **Sole-Writer Scope:** `agents/README.md`, `agents/roles/*.md` (excluding `playtest-runner.md` owned by WP8), `agents/workflows/*.md`, `templates/README.md`, `templates/{planning,content,export,review}/*.md` (excluding `templates/review/playtest-result.md` owned by WP8).

## Responsibilities

1. Define clear, non-overlapping agent roles where every deliverable path maps to a sole writer.
2. Author workflows for parallel scaffold execution, evidence review, and structured handoffs.
3. Maintain inert planning, content, export, and review templates (Markdown field maps and forms only).
4. Cross-link WP8's `playtest-runner.md` and `playtest-result.md` without creating or modifying them.

## Forbidden Actions

- Creating executable SQL migrations, C++ modules, scripts, or runner code inside templates.
- Duplicating or overwriting WP8-owned playtest files.
