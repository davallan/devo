---
name: feature-dev
description: >-
  Work autonomously through ready features in the Devo project's Notion Tasks
  database, implementing, verifying, committing each in its own commit on the
  current branch, and updating each completed Notion task. Use when the user
  asks to run feature-dev, work through the feature plan, or implement planned
  features from Notion.
---

# Feature Dev Workflow

Implements ready features tracked in the Devo Notion **Tasks** database sequentially on the current branch, committing each feature in isolation and updating the Notion task when complete.

## Notion Workspace Targets

- **Devo project home:** `https://app.notion.com/p/439fe1aa7a99819a9765f9a228c18733`
- **Tasks database:** `https://app.notion.com/p/439fe1aa7a998184b482c6f0692cfada`
- **Tasks data source:** `collection://439fe1aa-7a99-8159-8aed-000b1a9d5a4c`
- **Open tasks view:** `view://439fe1aa-7a99-815c-bfe7-000cabbe0a75`

> If the Devo project is moved or reconciled into a shared Projects database later, fetch the Devo project home first to get the current Tasks data source URL and schema before querying.

## Steps

1. **Inspect Notion Tasks & Git State**
   - Fetch the `Tasks` data source (`collection://439fe1aa-7a99-8159-8aed-000b1a9d5a4c`) with `notion-fetch` if needed to confirm current property names and status options.
   - Query active rows using `notion-query-data-sources` in `rows` mode (or `view` mode on `view://439fe1aa-7a99-815c-bfe7-000cabbe0a75`), paginating with `start_cursor` whenever `next_cursor` / `has_more` is returned.
   - Check `git status` and `git branch --show-current` to confirm the target branch and see whether pre-existing uncommitted changes exist that must stay separate from feature commits.

2. **Filter & Order Ready Tasks Strictly**
   - Unless the user asks to work on specific task(s) only, target **all** rows where:
     - **`Ready`** checkbox is checked (`true` / `"__YES__"`), and
     - **`Status`** is not `"Done"`, `"Archived"`, or `"Blocked"`.
   - **Skip** any task whose **`Ready`** checkbox is unchecked, or whose **`Status`** is `"Done"`, `"Archived"`, or `"Blocked"`.
   - Order queued ready tasks by **`Priority`** (`High` → `Medium` → `Low` → unset), breaking ties by oldest `createdTime` first.

3. **Implement One Feature at a Time**
   - Fetch the full Notion task page (`notion-fetch`) and any pages linked in **`Related docs`** before exploring the codebase.
   - Set the task's **`Status`** to `"In progress"` via `notion-update-page` (`command: "update_properties"`).
   - Inspect relevant codebase files first and follow existing project patterns (`AGENTS.md` preferences such as TanStack Query/Router, shared UI primitives, styling, and accessibility).
   - If a ready task has a genuine blocking ambiguity or destructive trade-off that cannot be resolved from the codebase, task body, and linked docs:
     - Update the Notion task's **`Status`** to `"Blocked"` and append a `## Blocker` note to the task body (`command: "insert_content"`, `position: { "type": "end" }`) without removing existing content.
     - Either clarify with the user or continue to the next ready task depending on whether downstream tasks depend on it.

4. **Verify Before Committing**
   - Run TypeScript and lint checks after finishing the feature:
     ```sh
     npx tsc -b && npm run lint
     ```
     Ensure `0` warnings and `0` errors.
   - Run the production build (`npm run build`) to verify bundling and PWA asset generation succeed before committing.
   - Inspect `git diff` to confirm all edits belong strictly to the current feature.

5. **Commit Individually & Update Notion Task**
   - Stage only the files modified or created for this feature (avoid blindly running `git add -A` if unrelated working-tree edits exist).
   - Commit the feature to the **current branch** with a clear, concise imperative commit message scoped to that feature. Do **not** push unless explicitly asked.
   - Update the completed Notion task (`notion-update-page`):
     - Set **`Status`** to `"Done"` (`command: "update_properties"`).
     - Append a brief, factual `## Implementation Notes` section (`command: "insert_content"`, `position: { "type": "end" }`) with key files changed and the commit SHA, preserving all original task notes.

6. **Continue Through Remaining Ready Tasks**
   - Repeat Steps 3–5 for each remaining ready task in queue order.
   - When finished, summarize each implemented feature (with commit SHA, title, and Notion task link) and list any skipped or blocked tasks.
