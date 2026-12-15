# om-open-pr: WeatherHub extension

Repo-local rules applied on top of `.claude/skills/om-open-pr/SKILL.md`. They only make that skill stricter.

- **Ask first.** The user is in the loop in this repository. Before the push and opening the PR, show what will happen (files, commit messages, branch, PR title) and wait for an explicit yes. Local commits need no approval, but say which commit you make and why (`.claude/CLAUDE.md`). This replaces the shared rule "Autonomous run — no user in the loop".
- **Stage files explicitly.** Replace `git add -A` in step 3 with `git add <path> ...` listing the intended files only, then check `git status --short` before committing. Never stage `.env*` (except `.env.example`), `.claude/settings.local.json` or keys.
- **Assignee.** Assign every PR to the repository owner (`LukaszLasota`) right after opening it. `gh pr edit --add-assignee` fails here (Projects classic GraphQL error); use `gh api -X POST repos/<repo>/issues/<n>/assignees -f 'assignees[]=LukaszLasota'`.
- **No labels.** `labels.enabled` is `false`: skip step 6 and the label-rationale comment entirely.
- **Language.** Commit messages, PR titles and PR bodies in English; replies to the user in Polish.
- **Attribution.** End commit messages and PR bodies with the attribution lines the session's instructions give.
- **Base branch.** Always `main`; the branch must have been created from an up-to-date `main`.
- **Checks before the PR.** Run the commands from `.ai/agentic.config.json` → `validation.commands` and report the result in the PR body's test plan.
