import { TEMPERATURE_UNITS, WIND_UNITS } from './units'

/** The header's colour (--wh-surface of tokens.css), for the bar of a phone's browser or the app's window. */
export const THEME_COLORS = { light: '#ffffff', dark: '#111a2e' } as const

const oneOf = (values: readonly string[]) => JSON.stringify(values)

/**
 * Runs in <head> before the page paints: puts the class "dark" on <html> from
 * the saved theme (weatherhub:settings:v1), else from the system preference,
 * so a reload never flashes the other theme. A saved theme counts only when
 * the whole object has the shape the settings store accepts (same unit lists),
 * so the store never flips the theme after hydration. Unreadable storage or
 * broken JSON count as no saved theme. Plain ES5: it runs before any build output.
 */
export const THEME_SCRIPT = `(function(){var t;try{var s=JSON.parse(localStorage.getItem('weatherhub:settings:v1')||'null');if(s&&${oneOf(TEMPERATURE_UNITS)}.indexOf(s.temperatureUnit)>=0&&${oneOf(WIND_UNITS)}.indexOf(s.windUnit)>=0)t=s.theme}catch(e){}try{var d=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}})()`

/**
 * Runs in <head> too: marks <html> with data-now when this browser keeps a
 * saved place or a place viewed last, so the start page can hold room for its
 * "Now" card before the stored list is read (no jump on load). Only a hint:
 * the card itself checks the stored values. Plain ES5, as above.
 */
export const NOW_HINT_SCRIPT = `(function(){try{var p=JSON.parse(localStorage.getItem('weatherhub:places:v1')||'null'),l=JSON.parse(localStorage.getItem('weatherhub:last-place:v2')||'null');var some=false;if(Object.prototype.toString.call(p)==='[object Array]')for(var i=0;i<p.length;i++)if(p[i]&&typeof p[i].id==='number')some=true;if(some||(l&&typeof l.slug==='string'))document.documentElement.setAttribute('data-now','')}catch(e){}})()`

/**
 * The same for the dashboard: data-dashboard, when this browser keeps a
 * layout, or someone is signed in, whose account may have one.
 */
export const DASHBOARD_HINT_SCRIPT = `(function(){try{var d=JSON.parse(localStorage.getItem('weatherhub:dashboard:v1')||'null'),a=JSON.parse(localStorage.getItem('weatherhub:account:v1')||'null');if((d&&d.tiles&&d.tiles.length>0)||(a&&typeof a.id==='string'))document.documentElement.setAttribute('data-dashboard','')}catch(e){}})()`
