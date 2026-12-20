import { onBeforeUnmount, ref, shallowRef } from 'vue'
import type { ChartColors } from '~/utils/hourly-chart'

const TOKENS: Record<keyof ChartColors, string> = {
  text: '--wh-text',
  muted: '--wh-muted',
  border: '--wh-border',
  surface: '--wh-surface',
  warm: '--wh-warm',
  accent: '--wh-accent'
}

function readColors(): ChartColors {
  const style = getComputedStyle(document.documentElement)
  const read = (name: string) => style.getPropertyValue(name).trim()
  return Object.fromEntries(
    Object.entries(TOKENS).map(([key, token]) => [key, read(token)])
  ) as unknown as ChartColors
}

/** Whether a media query matches, kept up to date while the component is shown. */
function media(query: string) {
  const list = window.matchMedia?.(query)
  const matches = ref(list?.matches ?? false)
  const onChange = (event: { matches: boolean }) => (matches.value = event.matches)
  list?.addEventListener('change', onChange)
  onBeforeUnmount(() => list?.removeEventListener('change', onChange))
  return matches
}

/**
 * What an ECharts canvas needs from the page, for chart components (browser
 * only). The canvas cannot use CSS variables: the theme's colours are read
 * now and whenever the theme class on <html> changes.
 */
export function useChartTheme() {
  const colors = shallowRef(readColors())
  const observer = new MutationObserver(() => (colors.value = readColors()))
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  onBeforeUnmount(() => observer.disconnect())
  return {
    colors,
    reducedMotion: media('(prefers-reduced-motion: reduce)'),
    // Tailwind's sm breakpoint: below it an axis has room for fewer labels.
    narrow: media('(max-width: 39.999rem)'),
    fontFamily: getComputedStyle(document.body).fontFamily || undefined
  }
}
