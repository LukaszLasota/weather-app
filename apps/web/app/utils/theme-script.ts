/**
 * Runs in <head> before the page paints: puts the class "dark" on <html> from
 * the saved theme (weatherhub:settings:v1), else from the system preference,
 * so a reload never flashes the other theme. When storage cannot be read it
 * changes nothing. Plain ES5: it runs before any build output.
 */
export const THEME_SCRIPT = `(function(){try{var s=JSON.parse(localStorage.getItem('weatherhub:settings:v1')||'{}');var t=s&&s.theme;var d=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}})()`
