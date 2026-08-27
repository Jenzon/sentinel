# App Directory Move Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move every tracked project file beneath `app/` while keeping `.git/` at the repository root.

**Architecture:** Treat `app/` as the new application working directory. Move every current tracked root entry together so all paths internal to the application remain unchanged.

**Tech Stack:** Git, Node.js, npm, TypeScript, Databricks AppKit

## Global Constraints

- Keep `.git/` at the repository root.
- Move every tracked project file under `app/`.
- Preserve paths relative to the application root.
- Do not create symlinks, duplicate files, or unrelated content changes.

---

### Task 1: Relocate the application

**Files:**
- Move: `.npmrc` to `app/.npmrc`
- Move: `APP_WORKSHOP.md`, `CLAUDE.md`, `README.md`, and `TEMPLATE_MAP.md` to `app/`
- Move: `app.yaml`, `appkit.plugins.json`, and all root TypeScript/tool configuration files to `app/`
- Move: `client/`, `config/`, `scripts/`, `server/`, and `tests/` to `app/`
- Move: `docs/` to `app/docs/`
- Move: `start.sh` and `package.json` to `app/`

**Interfaces:**
- Consumes: the tracked files at repository root
- Produces: a self-contained application rooted at `app/`

- [ ] **Step 1: Create the destination and move tracked root entries**

Run Git-aware moves for every tracked root entry:

```bash
mkdir app
git mv .npmrc APP_WORKSHOP.md CLAUDE.md README.md TEMPLATE_MAP.md app.yaml appkit.plugins.json client config docs drizzle.config.ts eslint.config.js package.json playwright.config.ts scripts server start.sh tests tsconfig.client.json tsconfig.json tsconfig.server.json tsconfig.shared.json tsdown.server.config.ts vitest.config.ts app/
```

- [ ] **Step 2: Verify the new layout**

Run:

```bash
git status --short
git ls-files | awk '$0 !~ /^app\// { print }'
```

Expected: Git reports the project files as renames into `app/`; the second command prints no tracked paths.

- [ ] **Step 3: Verify no file contents changed**

Run:

```bash
git diff --summary
git diff --check
```

Expected: the summary contains only renames and `git diff --check` reports no whitespace errors.

- [ ] **Step 4: Run project validation from the new application root**

Run:

```bash
cd app
npm test
npm run build:source
npm run build:client
```

Expected: each command exits successfully. If dependencies are unavailable locally, report the exact command and error without changing dependencies.

- [ ] **Step 5: Review the resulting change**

Run:

```bash
git status --short
git diff --stat
```

Expected: all intended paths are under `app/`, with no unrelated changes. Do not commit unless the user explicitly requests a commit.
