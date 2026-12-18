/**
 * Runs in <head> before the page paints: puts the class "dark" on <html> from
 * the saved theme (weatherhub:settings:v1), else from the system preference,
 * so a reload never flashes the other theme. Unreadable storage or broken
 * JSON count as no saved theme, as in the settings store. Plain ES5: it runs
 * before any build output.
 */
export const THEME_SCRIPT = `(function(){var t;try{t=JSON.parse(localStorage.getItem('weatherhub:settings:v1')||'{}').theme}catch(e){}try{var d=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}})()`
