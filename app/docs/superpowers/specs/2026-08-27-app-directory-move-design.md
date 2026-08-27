# App Directory Move Design

## Goal

Place every tracked project file under a single top-level `app/` directory while keeping the Git repository metadata at the repository root.

## Scope

- Move all tracked files and directories into `app/`.
- Preserve every path relative to the application root. For example, `server/server.ts` becomes `app/server/server.ts`.
- Keep `.git/` at the repository root.
- Do not alter file contents or application behavior.
- Do not add compatibility symlinks or duplicate files at the repository root.

## Implementation

Create `app/`, then use Git-aware moves for each tracked root entry. Since configuration, scripts, client code, server code, and documentation move together, their internal relative references remain unchanged. Development, build, test, and deployment commands must subsequently run from `app/`.

## Verification

- Confirm Git reports only renames, with no unintended content changes.
- Confirm no tracked project files remain outside `app/`.
- Run the project's available validation commands from `app/`.
- Confirm the repository remains clean except for the intended move.

## Error Handling

If validation reveals a tool that assumes the repository root is also the application root, update only that tool's invocation or path configuration and rerun the relevant check.
