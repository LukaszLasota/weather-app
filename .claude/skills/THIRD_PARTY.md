# Third-party skills

Copied by hand from pinned commits (no `npx skills`, no install scripts). Content read before copying on 2026-12-15: no network commands for the agent to run, no hidden or bidirectional Unicode characters, no executable scripts. Project decisions in `.claude/CLAUDE.md` take precedence over every skill below.

| Skill | Source | Commit | License | Local changes |
|---|---|---|---|---|
| `vue-best-practices` | [vuejs-ai/skills](https://github.com/vuejs-ai/skills) | `198f0cd` | MIT (repo `LICENSE`, © 2025 hyf0, SerKo) | none |
| `vue-testing-best-practices` | [vuejs-ai/skills](https://github.com/vuejs-ai/skills) | `198f0cd` | MIT (repo `LICENSE`, © 2025 hyf0, SerKo) | none |
| `vue-pinia-best-practices` | [vuejs-ai/skills](https://github.com/vuejs-ai/skills) | `198f0cd` | MIT (repo `LICENSE`, © 2025 hyf0, SerKo) | none |
| `reka-ui` | [onmax/nuxt-skills](https://github.com/onmax/nuxt-skills) | `c58c556` | MIT (declared in `SKILL.md` frontmatter only) | removed `scripts/` and `agents/`; the "Auto-generated" note in `components.md` points to the removed generator script |
| `nuxt-i18n` | [onmax/nuxt-skills](https://github.com/onmax/nuxt-skills) | `c58c556` | MIT (declared in `SKILL.md` frontmatter only) | removed `agents/` |
| `accessibility` | [oakoss/agent-skills](https://github.com/oakoss/agent-skills) | `85e3a39` | MIT (declared in `SKILL.md` frontmatter only) | none |
| `nestjs-best-practices` | [Kadajett/agent-nestjs-skills](https://github.com/Kadajett/agent-nestjs-skills) | `3986e0c` | MIT (declared in `SKILL.md` frontmatter only) | removed rules `db-*`, `micro-*`, `security-auth-jwt`, `perf-use-caching`, `arch-use-repository-pattern`, `perf-optimize-database` and their entries in `SKILL.md` and `rules/_sections.md`; removed the "Full Compiled Document" section linking to the full `AGENTS.md`. Kept rules still show TypeORM or JWT in examples (`arch-feature-modules`, `devops-use-config-module`, `security-rate-limiting`, `security-use-guards`): the project uses Drizzle and cookie sessions instead |
| `om-code-review` | [open-mercato/skills](https://github.com/open-mercato/skills) | `531b104` | MIT (repo `LICENSE`, © 2026 Open Mercato) | none; configured by `.ai/agentic.config.json` |
| `om-check-and-commit` | [open-mercato/skills](https://github.com/open-mercato/skills) | `531b104` | MIT (repo `LICENSE`, © 2026 Open Mercato) | none |
| `om-open-pr` | [open-mercato/skills](https://github.com/open-mercato/skills) | `531b104` | MIT (repo `LICENSE`, © 2026 Open Mercato) | none in the copy; repo-local extension in `.ai/skills/om-open-pr/SKILL.md` (ask first, explicit `git add`, no labels) |
| `grill-me` | [mattpocock/skills](https://github.com/mattpocock/skills) | `4cf254e` | MIT (repo `LICENSE`, © 2026 Matt Pocock) | removed `agents/` (OpenAI Codex metadata); `SKILL.md` unchanged. Only the user can invoke it; it hands over to `grilling` |
| `grilling` | [mattpocock/skills](https://github.com/mattpocock/skills) | `4cf254e` | MIT (repo `LICENSE`, © 2026 Matt Pocock) | removed `agents/` (OpenAI Codex metadata); `SKILL.md` unchanged |

`.ai/trackers/github.md` is `skills/om-setup-agent-pipeline/references/trackers/github.md` from open-mercato/skills `531b104` (MIT), with one added section: the `gh` token is scoped to the account that owns `origin`, with no fallback to another account.

Not taken: `drizzle-orm` (oakoss, written for PostgreSQL: `pgTable`, `.returning()`; to re-check in stage 1), the `nuxt` skill and the antfu collection (target the pre-release Nuxt 5), `om-auto-*` and other autonomous `om-*` skills (no user in the loop; `om-auto-review-pr` runs code from other people's PRs), `om-integration-tests` (later, with Playwright).

## Upstream license texts

All copied skills are under the MIT License, with these copyright holders:

- vuejs-ai/skills: Copyright (c) 2025 hyf0, SerKo
- open-mercato/skills: Copyright (c) 2026 Open Mercato
- onmax/nuxt-skills: onmax (MIT declared in frontmatter, no license file)
- oakoss/agent-skills: oakoss (MIT declared in frontmatter, no license file)
- Kadajett/agent-nestjs-skills: Kadajett (MIT declared in frontmatter, no license file)
- mattpocock/skills: Copyright (c) 2026 Matt Pocock

```
MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
