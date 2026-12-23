/**
 * Moves focus to the page itself. For a button that goes away with its
 * message, as after "Try again": focus would fall to <body>, and the next Tab
 * would start from the top.
 */
export const focusPage = () => document.getElementById('main')?.focus({ preventScroll: true })
