# Accessibility

The target is WCAG 2.1 AA. Back to the [README](../README.md).

## How it is checked

- **Automated, on every pull request:**
  - axe-core in the component tests (Vitest);
  - axe-core in the end-to-end tests (Playwright, WCAG 2.1 A and AA rules) on every page, in the light and the dark theme, on a desktop and a phone viewport (`apps/web/e2e/tests/accessibility.e2e.ts`).
- **Audit before the release (2026-12-21):**
  - **Keyboard:** every page at 390 px, in both themes. Every stop shows a visible focus ring, the order follows the page, and nothing is reachable only by mouse.
  - **Reflow (1.4.10):** no horizontal scrolling at 320 px on any page.
  - **Text resize (1.4.4):** text at 200% at 768 px and 1280 px. The 16-day forecast used to scroll sideways at 768 px; its wide columns now follow the list's own width in rem.
  - **Focus after navigation:** moving to another page inside the app puts focus on the new page's content. Before, it stayed on the link that was used. An end-to-end test covers it.
  - **Structure, as a screen reader gets it (the browser's accessibility tree):** landmarks (banner, navigation, main, footer), one `h1` per page, a labelled region with a heading per section, a text summary for every chart plus a table behind a button, and status messages for loading and errors.
  - **Lighthouse (mobile, production):** accessibility 100 and best practices 100 on the start, place and climate pages. SEO went from 82 to 100 with a `robots.txt` and a description in both languages.

## Not covered

- No test with a real screen reader (NVDA, VoiceOver, TalkBack) has been done yet; the accessibility tree above is what they read.
- WCAG 2.2 criteria are not a target, but nothing known breaks them (targets are at least 44 px).
