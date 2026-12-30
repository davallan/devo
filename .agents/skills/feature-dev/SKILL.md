---
name: feature-dev
description: >-
  Work autonomously through Ready and Plan tasks in the Devo project's Notion
  Tasks database—implementing, verifying, and committing Ready tasks in
  isolated commits on the current branch, and researching Plan tasks to add
  clear findings and implementation plans. Use when the user asks to run
  feature-dev, work through the feature plan, or implement/plan tasks from
  Notion.
---

# Feature Dev Workflow

Processes queued tasks in the Devo Notion **Tasks** database on the current branch:
- **`Ready` column (`Status = "Ready"`):** Implement sequentially, verify, commit each feature in isolation, and mark `"Done"`.
- **`Plan` column (`Status = "Plan"`):** Research thoroughly (without editing repo code) and update the Notion task with clear findings and an implementation plan if applicable.

## Notion Workspace Targets

- **Devo project home:** `https://app.notion.com/p/439fe1aa7a99819a9765f9a228c18733`
- **Tasks database:** `https://app.notion.com/p/439fe1aa7a998184b482c6f0692cfada`
- **Tasks data source:** `collection://439fe1aa-7a99-8159-8aed-000b1a9d5a4c`
- **Board view:** `view://439fe1aa-7a99-804d-b3ee-000c1db673e8`
- **Table view:** `view://439fe1aa-7a99-814d-8052-000c82a286ab`

> If the Devo project is moved or reconciled into a shared Projects database later, fetch the Devo project home first to get the current Tasks data source URL and schema before querying.

## Steps

1. **Inspect Notion Tasks & Git State**
   - Fetch the `Tasks` data source (`collection://439fe1aa-7a99-8159-8aed-000b1a9d5a4c`) with `notion-fetch` if needed to confirm current property names and status options (`Ideas`, `Plan`, `Ready`, `Blocked`, `In progress`, `Done`, `Archived`).
   - Query active rows using `notion-query-data-sources` in `rows` mode, paginating with `start_cursor` whenever `next_cursor` / `has_more` is returned.
   - Check `git status` and `git branch --show-current` to confirm the target branch and see whether pre-existing uncommitted changes exist that must stay separate from feature commits.

2. **Filter & Order Queued Tasks Strictly by Status**
   - Unless the user asks to work on specific task(s) only, build two queues strictly from **`Status`**:
     - **Ready queue:** rows where `Status === "Ready"`.
     - **Plan queue:** rows where `Status === "Plan"`.
   - **Skip** any task whose `Status` is `"Ideas"`, `"In progress"`, `"Blocked"`, `"Done"`, or `"Archived"`.
   - Order each queue by **`Priority`** (`High` → `Medium` → `Low` → unset), breaking ties by oldest `createdTime` first.
   - Process the **Ready queue** first, then the **Plan queue**.

3. **Implement Ready Tasks One at a Time (`Status = "Ready"`)**
   - Fetch the full Notion task page (`notion-fetch`) and any pages linked in **`Related docs`** (including any prior `## Research Findings` or `## Implementation Plan`) before exploring the codebase.
   - Set the task's **`Status`** to `"In progress"` via `notion-update-page` (`command: "update_properties"`).
   - Inspect relevant codebase files first and follow existing project patterns (`AGENTS.md` preferences such as TanStack Query/Router, `docs/UI_UX_GUIDE.md`, shared UI primitives, styling, and accessibility).
   - If a ready task has a genuine blocking ambiguity or destructive trade-off that cannot be resolved from the codebase, task body, and linked docs:
     - Update the Notion task's **`Status`** to `"Blocked"` and append a `## Blocker` note to the task body (`command: "insert_content"`, `position: { "type": "end" }`) without removing existing content.
     - Either clarify with the user or continue to the next queued task depending on whether downstream tasks depend on it.

4. **Verify Each Ready Task Before Committing**
   - Run TypeScript and lint checks after finishing the feature:
     ```sh
     npx tsc -b && npm run lint
     ```
     Ensure `0` warnings and `0` errors.
   - Run the production build (`npm run build`) to verify bundling and PWA asset generation succeed before committing.
   - Inspect `git diff` to confirm all edits belong strictly to the current feature.

5. **Commit Individually & Mark Ready Task Done**
   - Stage only the files modified or created for this feature (avoid blindly running `git add -A` if unrelated working-tree edits exist).
   - Commit the feature to the **current branch** with a clear, concise imperative commit message scoped to that feature. Do **not** push unless explicitly asked.
   - Update the completed Notion task (`notion-update-page`):
     - Set **`Status`** to `"Done"` (`command: "update_properties"`).
     - Append a brief, factual `## Implementation Notes` section (`command: "insert_content"`, `position: { "type": "end" }`) with key files changed and the commit SHA, preserving all original task notes.
   - Repeat Steps 3–5 for each remaining task in the Ready queue.

6. **Research & Plan Tasks (`Status = "Plan"`)**
   - Fetch the full Notion task page (`notion-fetch`) and any pages linked in **`Related docs`**.
   - If the task already contains a `## Research Findings` section and has no newer user notes/questions added after it, skip re-planning it and report it as already planned in the final summary.
   - Investigate the relevant codebase files (and external documentation, APIs, or libraries when relevant) to assess feasibility, constraints, UX/architecture trade-offs (`AGENTS.md`, `docs/UI_UX_GUIDE.md`), edge cases, and affected files.
   - Do **not** modify repository files or create commits for `Plan` tasks.
   - Update the Notion task page (`notion-update-page`, `command: "insert_content"`, `position: { "type": "end" }`), preserving all existing task notes and appending:
     - **`## Research Findings`**: Clear, concrete findings covering codebase context, options/trade-offs, constraints, and direct answers to questions in the task.
     - **`## Implementation Plan`** *(whenever the task is actionable for implementation)*: A concrete, concise step-by-step plan listing target files, data/UI approach, verification steps, and any open questions or decisions for the user to review.
   - Keep the task's **`Status`** as **`"Plan"`** so the user can review the plan and move it to **`Ready`** when they want it implemented (do not auto-move to `Ready` or implement it during the same run).

7. **Summarize Results**
   - When finished, present a concise summary listing:
     - Implemented **Ready** tasks (commit SHA, title, and Notion task link).
     - Researched & planned **Plan** tasks (headline findings/open questions and Notion task link).
     - Any skipped, already-planned, or blocked tasks.
