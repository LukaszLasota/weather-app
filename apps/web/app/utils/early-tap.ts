declare global {
  interface Window {
    /** The button with `data-early-tap` that was tapped last, unless something else was done since. */
    earlyTap?: Element | null
  }
}

/**
 * Runs in <head>: keeps a tap made before the page came alive, for the
 * button's component to answer once it is there. What was done last counts: a
 * tap elsewhere, or a word typed in the search, takes it back. Plain ES5: it
 * runs before any build output.
 */
export const EARLY_TAP_SCRIPT = `addEventListener('click',function(e){var t=e.target;window.earlyTap=t.closest?t.closest('[data-early-tap]'):null});addEventListener('input',function(){window.earlyTap=null})`
