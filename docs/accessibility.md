# Accessibility

The target is WCAG 2.1 AA. Back to the [README](../README.md).

## How it is checked

- **Automated, on every pull request:**
  - axe-core in the component tests (Vitest);
  - axe-core in the end-to-end tests (Playwright, WCAG 2.1 A and AA rules) on every page, in the light and the dark theme, on a desktop and a phone viewport (`apps/web/e2e/tests/accessibility.e2e.ts`);
  - the same tests check that no page scrolls sideways at 320 px, or at 390 px with text at 200%.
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
- **Audit of the warnings, air, rivers and map layers (2026-12-23, on production, with a level 2 warning announced for the place):**
  - **Keyboard:** the start page, a place, its climate and the three new layers at 390 px, in both themes. Every stop has a visible focus ring and is in view. The layer switch is one stop (a radio group); the warnings open and close with Enter; the name of a station in the table opens its panel, as a click on its point does.
  - **Without colour:** a warning says its level in words, a station its index, a gauge its state; the legend counts the counties or stations of each colour.
  - **Without the map:** the warnings are also a list with the names of their counties, the stations and gauges a table with a choice of voivodeship.
  - **Reflow and text resize:** nothing scrolls sideways at 320 px, nor with text at 200% at 768 and 1280 px. At 390 px with text at 200% seven pages did (the 16-day forecast, the weather now, the records, long words), and the start page with a saved place; the units menu was cut off. Fixed, and tested since.
  - **Lighthouse** (2026-12-24, after the fixes, the median of three runs each): accessibility, best practices and SEO 100 on every page and layer; performance on a phone 100 on the start page, 87 on a place, 82 on its climate and 96 to 100 on the map's layers; 99 or 100 everywhere on a desktop.
- **Audit of the climate since 1940 and the comparison of two cities (2026-12-24, on the build of the release with the live site's data):**
  - **Keyboard:** the climate page, a city's climate, and the comparison both with its data and with a city still being downloaded, at 390 px, in both themes. Every stop has a visible focus ring, a name, and is in view. A choice of a city keeps focus on its list, and the new comparison is announced.
  - **Without colour:** the two cities' lines differ in their dashes too, and the legend, the sentence above the chart and the tables name them.
  - **Charts:** each has a text summary from the start, also while its code is loading, and a table behind a button.
  - **Reflow and text resize:** no page scrolls sideways at 320 px, nor with text at 200% at 390, 768 and 1280 px; the table of the two cities scrolls inside its own frame, which the keyboard reaches.
  - **Lighthouse** (2026-12-24, on production, the median of three runs each): accessibility, best practices and SEO 100; performance on a phone 92 on the comparison, 92 on a city's climate (82 before its data stopped waiting for the city's name) and 95 on a place (87 before); 99 or 100 on a desktop.
- **Audit of the account pages (2026-12-25, on production and on the build of the release, with the API's answers about an account replaced by made-up ones):**
  - **Keyboard:** signing in, signing up, the pages opened from a mail, the account and the question before deleting it, at 390 px, in both themes. Every stop has a visible focus ring, a name, and is in view. The question keeps focus inside, starts on "Cancel", and Escape brings focus back to its button.
  - **Screen reader's view:** every field has a label, the button that shows a password says so by name, the two "Disconnect" and "Connect" buttons name Google or GitHub, and each of the three sections of the account page is a region with a heading and a status message.
  - **Reflow and text resize:** nothing scrolls sideways at 320 px, nor with text at 200% at 390, 768 and 1280 px. At 390 px with text at 200% a long name had two letters a line and a password field was left about a third of the screen. Fixed, and tested since.
  - **Lighthouse** (on production, the median of three runs each): accessibility and best practices 100 on signing in and signing up, performance 100 on a phone and a desktop. SEO is 63 there on purpose: these pages ask search engines not to list them.
  - **Since then** (2026-12-28): the list of signed-in devices works with the keyboard alone, in a test. Each button names its device and when it signed in, and when a row goes away the focus moves to the list. The button of the account in the header showed the initials without having them in its name (2.5.3). Fixed, and tested since.
- **Audit of the dashboard (2026-12-28, on the build of the release, in both languages: the first visit, eight tiles, changing the layout, and the window with a tile):**
  - **Keyboard:** at 390 px, in both themes. Every stop has a visible focus ring, a name, and is in view. A whole dashboard can be made and arranged with the keyboard alone (end-to-end test). The handle for dragging is only for a mouse or a finger, so it is not a stop: the buttons next to it do the same. After each change the focus stays on the button used, or goes to what replaces it ("Undo" after "Remove").
  - **The window:** it keeps the focus inside; Escape closes the list of suggestions first, then the window, and the focus goes back to the button that opened it.
  - **Screen reader's view:** the tiles are a list, each with a heading that names the data and the place. The buttons of a tile name it too, a move is announced ("Now, Kraków: place 2 of 8"), and the small charts have a sentence instead.
  - **Reflow and text resize:** nothing scrolls sideways at 320 px, nor with text at 200% at 390, 768 and 1280 px. The English heading, one long word, did by 8 px on a phone with text at 200%. Fixed, and tested since at 375 px.
  - **Lighthouse** (on production, with eight tiles, the median of three runs each): accessibility, best practices and SEO 100; performance 95 on a phone, 100 on a desktop. The other pages that day: on a phone 100 on the start page and the map and 92 on a place, on a desktop 99 or 100. The place had 97 on 2026-12-25; measured locally side by side on the same data, 2.4.2 and this version are within a point of each other (the largest paint comes about 0.2 s later, with 26 KB more script), so the dashboard explains little of the drop.
- **Audit of the installed app and the site without a connection (2026-12-28, on the build of the release, with the network cut after a visit: the start page with saved places, a place, its climate, the dashboard with eight tiles, the map; and the window with the steps for an iPhone):**
  - **Keyboard:** at 390 px, in both themes, in Polish, and for the place, the dashboard, the map and the window in English too. Every stop has a visible focus ring, a name, and is in view. The window keeps the focus inside, and Escape gives it back to the button in the footer. When that button goes away, after the browser's own question, the focus goes to the content.
  - **Screen reader's view:** losing the network is announced ("No internet connection", with what is shown and what does not work). Each old value has the time of its data in words next to it. What could not be had says so in a sentence instead of an empty place, and warnings are never "none" then. The buttons that open a window say so (`aria-haspopup`), as those that open a question already did.
  - **Reflow and text resize:** nothing scrolls sideways at 320 px, nor with text at 200% at 390, 768 and 1280 px.
  - **Lighthouse** (on production): accessibility, best practices and SEO 100. Performance on a phone, the median of three runs each: 94 on the dashboard, 100 on the start page and 99 on the map (95, 100 and 100 before the service worker), and on a desktop 99 or 100, in one run each. The place varied that evening, on a computer busy with other work: 89 as the median of ten runs, from 80 to 94 (92 before). Measured locally in turns, five runs each, the same build has 84 with the service worker and 83 without it, so it is not what slows the page.
- **Audit of the activity planner (2026-12-29, on a local run of the version to be released with made-up answers of the API: the planner of a place, the card on the forecast page, and a dashboard with a small and a wide planner tile, in both languages):**
  - **Keyboard:** at 390 px, in both themes. Every stop has a visible focus ring, a name, and is in view. An activity is one button that opens its hours; the table of hours is a stop of its own, so it can be scrolled with the arrows.
  - **Screen reader's view:** the bars are for the eye only: the best hours, and which hours to avoid and why, are in words in the name of the button, and the table says the rating of each hour in words. On a phone the button says whether its hours are open, beside them on a wide screen whether it is the chosen one.
  - **Reflow and text resize:** the page does not scroll sideways at 320 px, nor with text at 200% at 390, 768 and 1280 px. The table of hours did push the page by up to 194 px on a phone with text at 200%. Now only the table scrolls, and it is tested.
  - **Lighthouse** (the planner of a place, on production, the median of three runs each): accessibility, best practices and SEO 100; performance 99 on a phone, 100 on a desktop.

## Not covered

- No test with a real screen reader (NVDA, VoiceOver, TalkBack) has been done yet; the accessibility tree above is what they read.
- Leaving the error page for the start page leaves focus on the document, not on the content: the error page has its own layout, which the app's replaces.
- At 320 px and with enlarged text on a phone, the 16-day forecast takes two lines a day and leaves out the column names and the bar between the lowest and the highest temperature; the numbers stay, and screen readers get a whole sentence a day either way.
- WCAG 2.2 is not a target. Buttons and navigation are at least 44 px high; links inside text are not.
