/**
 * Runs in <head>: marks a button with `data-early-tap` that is tapped, so that
 * a tap made before the page came alive is not lost: the button's component
 * looks for the mark once it is there. Plain ES5: it runs before any build output.
 */
export const EARLY_TAP_SCRIPT = `addEventListener('click',function(e){var b=e.target.closest('[data-early-tap]');if(b)b.setAttribute('data-early-tap','tapped')})`
