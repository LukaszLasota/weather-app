import type { ChartColors } from '~/utils/hourly-chart'
import { useMedia } from './useMedia'
import { useThemeColors } from './useThemeColors'

const TOKENS: Record<keyof ChartColors, string> = {
  text: '--wh-text',
  muted: '--wh-muted',
  border: '--wh-border',
  surface: '--wh-surface',
  warm: '--wh-warm',
  accent: '--wh-accent'
}

/**
 * What an ECharts canvas needs from the page, for chart components (browser
 * only).
 */
export function useChartTheme() {
  return {
    colors: useThemeColors(TOKENS),
    reducedMotion: useMedia('(prefers-reduced-motion: reduce)'),
    // Tailwind's sm breakpoint: below it an axis has room for fewer labels.
    narrow: useMedia('(max-width: 39.999rem)'),
    fontFamily: getComputedStyle(document.body).fontFamily || undefined
  }
}
