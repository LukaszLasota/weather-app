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
  - **Focus after navigation:** moving to another page inside the app puts focus on the new page's content. Before, it stayed on the link that was used. The same page in the other language keeps focus on the language switch. End-to-end tests cover both.
  - **Structure, as a screen reader gets it (the browser's accessibility tree):** landmarks (banner, navigation, main, footer), one `h1` per page, a labelled region with a heading per section, a text summary for every chart plus a table behind a button, and status messages for loading and errors.
  - **Lighthouse:** on production before these fixes, accessibility 100 and best practices 100 on the start, place and climate pages, SEO 82 (no `robots.txt`, no description). With both added, production scores (2026-12-21, start, place and climate pages): accessibility, best practices and SEO 100 on a phone and a desktop; performance 96, 88 and 92 on a phone, 100 on a desktop.
- **Audit of the map page (2026-12-23, on production, with the panel of a chosen city open):**
  - **Keyboard:** every stop at 390 px, in both themes, has a visible focus ring and is in view. The order is the map, its markers (the biggest city first), its credits and buttons, the slider, the panel, the table. Arrow keys move the map, plus and minus zoom; Enter on a marker moves focus to the panel, Escape brings it back.
  - **Without a pointer:** a click on any point of the map has no keyboard equivalent on the map itself. The same forecast is reached by the search, and the cities by their markers and the table.
  - **Without the map:** the table has every city and follows the slider; without WebGL 2 a message says so and the rest of the page works (end-to-end test).
  - **Reflow and text resize:** no horizontal scrolling of the page at 320 px, nor with text at 200% at 390, 768 and 1280 px; the table scrolls sideways inside its own frame at 320 px, and at 390 px with text at 200%.
  - **Screen reader's view:** the map is a named region, each marker a button that says the temperature, the city, the precipitation and the hour; the panel is a region with a heading, and its weather is announced when it loads.
  - **Lighthouse:** accessibility, best practices and SEO 100; performance 100 on a phone, 99 on a desktop.

## Not covered

- No test with a real screen reader (NVDA, VoiceOver, TalkBack) has been done yet; the accessibility tree above is what they read.
- Leaving the error page for the start page leaves focus on the document, not on the content: the error page has its own layout, which the app's replaces.
- At 320 px the bar between the lowest and highest temperature in the 16-day forecast narrows to nothing; the numbers on both sides stay.
- WCAG 2.2 is not a target. Buttons and navigation are at least 44 px high; links inside text are not.
