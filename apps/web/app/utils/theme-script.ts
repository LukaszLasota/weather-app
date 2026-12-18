import { TEMPERATURE_UNITS, WIND_UNITS } from './units'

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
