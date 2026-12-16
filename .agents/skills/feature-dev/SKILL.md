---
name: feature-dev
description: >-
  Work autonomously through ready features in the root FEATURE_PLAN.md table from top
  to bottom, implementing, verifying, committing each in its own commit on the current
  branch, and marking completed rows. Use when the user asks to run feature-dev, work
  through the feature plan, or implement planned features from FEATURE_PLAN.md.
---

# Feature Dev Workflow

Implements planned features listed in [FEATURE_PLAN.md](../../../FEATURE_PLAN.md) sequentially from top to bottom on the current branch, committing each feature in isolation.

## Steps

1. **Inspect Plan & Git State**
   - Read `FEATURE_PLAN.md` at the repository root.
   - Check `git status` and `git branch --show-current` to confirm the target branch and see whether there are pre-existing uncommitted changes that must stay separate from feature commits.
   - Unless the user asks to work on specific feature(s) only, target **all** rows where **Ready** is checked (`[x]`) and **Done** is unchecked (`[ ]`), in top-to-bottom order.

2. **Filter Rows Strictly**
   - **Skip** any row whose **Done** column is already checked (`[x]`).
   - **Skip** any row whose **Ready** column is unchecked (`[ ]`).
   - Treat rows in order from the top of the table to the bottom.

3. **Implement One Feature at a Time**
   - Review the row's **Feature**, **Description**, and **Development Notes** before exploring the codebase.
   - Inspect relevant files first and follow existing project patterns (`AGENTS.md` preferences such as TanStack Query/Router, shared UI primitives, styling, and accessibility).
   - If a ready row has a genuine blocking ambiguity or destructive trade-off that cannot be resolved from the codebase and `Development Notes`, record the blocker in **Development Notes**, leave **Done** unchecked, and either clarify with the user or continue to the next ready row depending on whether downstream features depend on it.

4. **Verify Before Committing**
   - Run TypeScript and lint checks after finishing the feature:
     ```sh
     npx tsc -b && npm run lint
     ```
     Ensure `0` warnings and `0` errors.
   - Run the production build (`npm run build`) to verify bundling and PWA asset generation succeed before committing.
   - Inspect `git diff` to confirm all edits belong strictly to the current feature.

5. **Commit Individually & Update Plan**
   - Stage only the files modified/created for this feature (avoid blindly running `git add -A` if unrelated working-tree edits exist; `FEATURE_PLAN.md` is git-ignored and stays out of git).
   - Commit the feature to the **current branch** with a clear, concise imperative commit message scoped to that feature. Do **not** push unless explicitly asked.
   - Update `FEATURE_PLAN.md`:
     - Change **Done** from `[ ]` to `[x]` on that row.
     - Optionally append brief, factual implementation notes (e.g., key files or commit summary) to **Development Notes** without deleting the user's original notes.

6. **Continue Through Remaining Ready Rows**
   - Repeat Steps 3–5 for each remaining ready, uncompleted row from top to bottom.
   - When finished, summarize each implemented feature (with commit SHA and title) and list any skipped or blocked rows.
